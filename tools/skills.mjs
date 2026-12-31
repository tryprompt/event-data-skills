#!/usr/bin/env node
// Makes and maintains the skills. `npm test` fails when a skill is out of step with this.
//
//   npm run new -- <name> "<Title>" "<What it does.>"   a new skill from template/
//   npm run sync                                        copy shared/ and the common steps into every skill, and remake the samples and examples

import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { execFileSync } from "node:child_process"
import { withCommonParts } from "./common.mjs"
import { sampleFor } from "./sample.mjs"

const root = fileURLToPath(new URL("..", import.meta.url))

/**
 * Installing a skill copies its own folder and nothing beside it, so each one carries its own copy
 * of shared/ and of the common steps in template/SKILL.md.template.
 */
function sync(name) {
  const skill = join(root, "skills", name)
  cpSync(join(root, "shared"), skill, { recursive: true })
  const instructions = join(skill, "SKILL.md")
  const template = readFileSync(join(root, "template", "SKILL.md.template"), "utf8").replaceAll("{{name}}", name)
  writeFileSync(instructions, withCommonParts(readFileSync(instructions, "utf8"), template))
  mkdirSync(join(skill, "assets"), { recursive: true })
  writeFileSync(join(skill, "assets", "sample.json"), sampleFor(name))
  const cwd = mkdtempSync(join(tmpdir(), "example-"))
  execFileSync(process.execPath, [join(skill, "scripts", "run.mjs"), "--sample"], { cwd, stdio: ["ignore", "ignore", "inherit"] })
  for (const kind of ["md", "html"]) {
    cpSync(join(cwd, "prompt-reports", name, `sample.${kind}`), join(root, "examples", `${name}.${kind}`))
  }
}

function create(name, title, about) {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name ?? "") || !title || !about) {
    throw new Error('Usage: npm run new -- <lower-case-name> "<Title>" "<What it does.>"')
  }
  if (existsSync(join(root, "skills", name))) throw new Error(`skills/${name} already exists.`)
  const words = { name, title, about }
  const places = {
    "SKILL.md.template": `skills/${name}/SKILL.md`,
    "report.mjs": `skills/${name}/scripts/report.mjs`,
    "report.test.mjs": `test/${name}.test.mjs`,
  }
  for (const [from, to] of Object.entries(places)) {
    const text = readFileSync(join(root, "template", from), "utf8").replace(/\{\{(\w+)\}\}/g, (_, word) => words[word])
    mkdirSync(dirname(join(root, to)), { recursive: true })
    writeFileSync(join(root, to), text)
  }
  sync(name)
  console.log(`Made skills/${name}. Next: write its scripts/report.mjs, then npm run sync && npm test`)
}

const [command, ...rest] = process.argv.slice(2)
if (command === "new") create(...rest)
else if (command === "sync") readdirSync(join(root, "skills")).forEach(sync)
else {
  console.error("Usage: node tools/skills.mjs new | sync")
  process.exitCode = 1
}
