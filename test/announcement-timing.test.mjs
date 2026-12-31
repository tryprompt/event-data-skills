import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import report from "../skills/announcement-timing/scripts/report.mjs"

const sample = JSON.parse(readFileSync(new URL("../skills/announcement-timing/assets/sample.json", import.meta.url), "utf8"))
const EVENT = { ...sample.readings[0].windows[0].events[0], status: "scheduled", start_date: "2027-01-31", format: "concert" }
const seen = (day) => ({ ...EVENT, first_seen_at: `${day}T09:00:00Z` })
const FIVE = ["2027-01-21", "2027-01-11", "2027-01-01", "2026-12-22", "2026-12-12"].map(seen) // 10 to 50 days
const build = (events, options = {}) =>
  report.build({ reading: { read_on: "2027-01-20", windows: [{ from: "2027-01-20", to: "2027-02-02", events }] }, options })

test("it reads the next two weeks, whatever date is asked about", () => {
  const windows = report.windows({ options: { date: "2027-06-01" }, today: "2027-01-04" })
  assert.deepEqual(windows, [{ from: "2027-01-04", to: "2027-01-17" }])
})

test("it counts back from your date, and says when a day has passed", () => {
  assert.equal(
    build(FIVE, { date: "2027-02-28" }).answer,
    `For Sunday 28 February, list yours by Friday 29 January to be as early as half of the ${EVENT.format}s, or by Tuesday 19 January (already passed) to be among the earliest quarter. ` +
      `Of the 5 ${EVENT.format}s from Wednesday 20 January to Tuesday 2 February, half were listed at least 30 days ahead and a quarter at least 40 days ahead.`,
  )
})

test("an event without a first day is left out, and too few give no answer", () => {
  assert.match(build([...FIVE.slice(1), { ...EVENT, first_seen_at: null }]).answer, /Too few/)
})

test("a reading that stopped early names only the days it reached", () => {
  const window = { from: "2027-01-20", to: "2027-02-02", through: "2027-01-22", events: FIVE }
  assert.match(report.build({ reading: { read_on: "2027-01-20", windows: [window] }, options: {} }).sections[0].text, /^Wednesday 20 January to Friday 22 January: 5 events/)
})
