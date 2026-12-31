import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import report from "../skills/{{name}}/scripts/report.mjs"

const sample = JSON.parse(readFileSync(new URL("../skills/{{name}}/assets/sample.json", import.meta.url), "utf8"))

test("it reads seven days from the day asked for", () => {
  assert.deepEqual(report.windows({ options: { from: "2027-01-04" } }), [{ from: "2027-01-04", to: "2027-01-10" }])
})

test("it counts only what is going ahead", () => {
  const reading = structuredClone(sample.readings.at(-1))
  for (const { events } of reading.windows) for (const event of events) event.status = "cancelled"
  assert.match(report.build({ reading }).answer, /0 events/)
})
