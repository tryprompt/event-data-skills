import { spawnSync } from "node:child_process"
import { existsSync, writeFileSync } from "node:fs"
import { createInterface } from "node:readline/promises"
import { Writable } from "node:stream"

function stop(message) {
  console.error(message)
  process.exitCode = 1
}

function keyFileIsPrivate() {
  const { status, stderr } = spawnSync("git", ["check-ignore", "-q", "--", ".env"], {
    encoding: "utf8",
    env: { ...process.env, LC_ALL: "C" },
  })
  return status === 0 || (status === 128 && stderr.startsWith("fatal: not a git repository (or any of the parent directories)"))
}

async function hiddenKey() {
  const output = new Writable({ write(_chunk, _encoding, done) { done() } })
  const prompt = createInterface({ input: process.stdin, output, terminal: true, historySize: 0 })
  const cancel = new AbortController()
  prompt.once("SIGINT", () => cancel.abort())
  prompt.once("close", () => cancel.abort())
  try {
    process.stderr.write("Paste your Prompt Data API key (hidden) and press Enter: ")
    return (await prompt.question("", { signal: cancel.signal })).trim()
  } finally {
    prompt.close()
    process.stderr.write("\n")
  }
}

export async function saveKey() {
  if (process.env.PROMPT_API_KEY) {
    console.log("PROMPT_API_KEY is already set in your environment. No file changed.")
    return
  }
  if (!keyFileIsPrivate()) {
    return stop("Cannot confirm that Git ignores .env. Set PROMPT_API_KEY in your environment, or ensure .env is untracked and ignored before rerunning setup.")
  }
  if (existsSync(".env")) {
    return stop("This folder already has a .env file. Add or update PROMPT_API_KEY in that file and keep it out of Git.")
  }
  if (!process.stdin.isTTY) return stop("Run setup in an interactive terminal or set PROMPT_API_KEY in your environment.")
  try {
    const key = await hiddenKey()
    if (!/^prm_(?:live|test)_[a-zA-Z0-9]{49}$/.test(key)) return stop("Paste the full Prompt Data key. Nothing was saved.")
    writeFileSync(".env", `PROMPT_API_KEY=${key}\n`, { flag: "wx", mode: 0o600 })
    console.log("Saved the key in this folder’s .env file. Keep it private.")
  } catch (error) {
    if (error.name === "AbortError") return stop("Cancelled. Nothing was saved.")
    stop("Could not save your key. Check that you can create a new .env file in this folder.")
  }
}
