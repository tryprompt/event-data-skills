import assert from "node:assert/strict"
import { execFile, execFileSync } from "node:child_process"
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { createServer } from "node:http"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"

const cli = fileURLToPath(new URL("../bin/skills.mjs", import.meta.url))
const execute = promisify(execFile)

function project(t) {
  const cwd = mkdtempSync(join(tmpdir(), "prompt-skills-"))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const run = (args, env = {}) => execute(process.execPath, [cli, ...args], { cwd, env: { PATH: process.env.PATH, ...env } })
  return { cwd, run }
}

test("the quickstart writes all three sample formats in the caller's folder", async t => {
  const { cwd, run } = project(t)
  const { stdout } = await run(["sample"])
  assert.match(stdout, /6 February with 2/)
  assert.match(stdout, /Nothing was charged/)
  assert.deepEqual(readdirSync(join(cwd, "prompt-reports/date-clash-checker")).sort(), [
    "sample.csv", "sample.html", "sample.md",
  ])
})

test("sample accepts a skill name, never a path or live query flags", async t => {
  const { run } = project(t)
  assert.match((await run(["sample", "whats-on-newsletter"])).stdout, /newsletter/i)
  await assert.rejects(run(["sample", "../../wrong"]), /Choose a skill/)
  await assert.rejects(run(["sample", "date-clash-checker", "--city", "amsterdam"]), /at most one/)
})

test("setup does not accept a key as an argument or overwrite an existing .env", async t => {
  const { cwd, run } = project(t)
  const before = "OTHER_SETTING=keep\n"
  writeFileSync(join(cwd, ".env"), before)
  for (const args of [["setup", "private-value"], ["setup"]]) {
    await assert.rejects(run(args), error => {
      assert.equal(error.code, 1)
      assert.doesNotMatch(error.stdout + error.stderr, /private-value|OTHER_SETTING/)
      return true
    })
    assert.equal(readFileSync(join(cwd, ".env"), "utf8"), before)
  }
})

test("setup refuses unignored and tracked key files, even after adding an ignore rule", async t => {
  const { cwd, run } = project(t)
  const env = { GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" }
  execFileSync("git", ["init", "-q"], { cwd, env })
  await assert.rejects(run(["setup"], env), /Cannot confirm/)
  assert.deepEqual(readdirSync(cwd), [".git"])
  writeFileSync(join(cwd, ".env"), "")
  execFileSync("git", ["add", ".env"], { cwd, env })
  writeFileSync(join(cwd, ".gitignore"), ".env\n")
  await assert.rejects(run(["setup"], env), /Cannot confirm/)
})

test("setup refuses to create a file when Git cannot check it", async t => {
  const { cwd, run } = project(t)
  await assert.rejects(run(["setup"], { PATH: cwd }), /Cannot confirm/)
  assert.deepEqual(readdirSync(cwd), [])
})

test("cities and a newsletter dry run only make free market requests", async t => {
  const { cwd, run } = project(t)
  const requests = []
  const server = createServer((request, response) => {
    requests.push([request.url, request.headers.authorization])
    response.setHeader("Content-Type", "application/json")
    response.end(JSON.stringify({ data: [{ key: "amsterdam", name: "Amsterdam", timezone: "Europe/Amsterdam", country: "NL", events: 3 }] }))
  })
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve))
  t.after(() => server.close())
  writeFileSync(join(cwd, ".env"), "PROMPT_API_KEY=sample-secret\n")
  const env = { PROMPT_API_URL: `http://127.0.0.1:${server.address().port}` }
  const cities = await run(["cities"], env)
  const preview = await run(["whats-on-newsletter", "--city", "amsterdam", "--max-credits", "5", "--dry-run"], env)
  assert.match(cities.stdout, /Amsterdam/)
  assert.match(preview.stdout, /stops at 5 credits/)
  assert.doesNotMatch(cities.stdout + cities.stderr + preview.stdout + preview.stderr, /sample-secret/)
  assert.deepEqual(requests, Array(2).fill(["/v1/markets", "Bearer sample-secret"]))
})
