#!/usr/bin/env node
import { spawnSync } from "node:child_process"
import { readdirSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { saveKey } from "./setup.mjs"

const folder = new URL("../skills/", import.meta.url)
const names = readdirSync(folder, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort()
const command = "npx tryprompt/event-data-skills"

function launch(name, args) {
  if (!names.includes(name)) {
    console.error(`Choose a skill with ${command} --help.`)
    process.exitCode = 1
    return
  }
  const script = fileURLToPath(new URL(`${name}/scripts/run.mjs`, folder))
  const result = spawnSync(process.execPath, [script, ...args], { stdio: "inherit" })
  process.exitCode = result.status ?? 1
}

const [action = "--help", ...args] = process.argv.slice(2)
switch (action) {
  case "--help":
  case "help":
    console.log(`Prompt Data · Event skills

${command} sample                  Try the date clash checker for free
${command} sample <skill>          Try another report on sample data
${command} setup                   Save your key in this folder
${command} cities                  Check your key and list cities for free
${command} <skill> --help          See how to run a report

${names.join("\n")}`)
    break
  case "setup":
  case "cities":
    if (args.length) {
      console.error(`Use ${command} ${action} without any arguments. Keep keys out of the command line.`)
      process.exitCode = 1
    } else if (action === "setup") {
      await saveKey()
    } else {
      launch("date-clash-checker", ["--cities"])
    }
    break
  case "sample":
    if (args.length > 1) {
      console.error(`Use ${command} sample with at most one skill name.`)
      process.exitCode = 1
    } else {
      launch(args[0] ?? "date-clash-checker", ["--sample"])
    }
    break
  default:
    launch(action, args)
}
