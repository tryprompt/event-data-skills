import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import report from "../skills/date-clash-checker/scripts/report.mjs"

const sample = JSON.parse(readFileSync(new URL("../skills/date-clash-checker/assets/sample.json", import.meta.url), "utf8"))
const [EVENT] = sample.readings[0].windows[0].events
const night = (from, count, more = {}) => ({
  from, to: from, complete: true, ...more, events: Array.from({ length: count }, () => ({ ...EVENT, start_date: from, status: "scheduled" })),
})
const build = (...windows) => report.build({ reading: { read_on: "2027-01-04", windows }, options: {} })

test("it reads the asked night first, then the same weekday around it, and never the past", () => {
  const days = report.windows({ options: { date: "2027-01-16" }, today: "2027-01-04" }).map(({ from }) => from)
  assert.deepEqual(days, ["2027-01-16", "2027-01-09", "2027-01-23", "2027-01-30"])
  assert.throws(() => report.windows({ options: { date: "2027-01-01" }, today: "2027-01-04" }), /has passed/)
})

test("it says how the night compares, and one event more or less decides nothing", () => {
  const { answer } = build(night("2027-01-16", 4), night("2027-01-09", 9), night("2027-01-23", 1), night("2027-01-30", 5))
  assert.equal(
    answer,
    "Saturday 16 January is an ordinary Saturday, with 4 events listed. Next to it, of the 3 other Saturdays compared: 1 busier (Saturday 9 January with 9), 1 about as busy and 1 quieter (Saturday 23 January with 1).",
  )
})

test("a night that was not fully read is never compared", () => {
  const { answer, sections } = build(night("2027-01-16", 3), night("2027-01-09", 5), night("2027-01-23", 0, { complete: false }))
  assert.match(answer, /of the 1 other Saturday compared: 1 busier/)
  assert.equal(sections[0].table.rows.length, 2)
  assert.match(build(night("2027-01-16", 3, { complete: false }), night("2027-01-09", 5)).answer, /at least 3 events listed\.$/)
})

test("it opens with how the night stands, and names who is on around it and where it looked", () => {
  const standing = (...counts) => build(night("2027-01-16", 3), ...counts.map((count, at) => night(`2027-01-2${at + 3}`, count))).answer
  assert.match(standing(8, 9), /^Saturday 16 January is the quietest of the Saturdays compared, with 3 events listed\./)
  assert.match(standing(1, 1), /is the busiest of the/)
  assert.match(standing(8, 9, 3), /is on the quiet side,/)
  assert.match(standing(1, 1, 3), /is on the busy side,/)
  assert.match(standing(4, 2), /is an ordinary Saturday, .* compared: 2 about as busy\.$/)
  const { sections } = build(night("2027-01-16", 1), night("2027-01-09", 10), night("2027-01-23", 0))
  const list = sections.find(({ heading }) => heading === "On the other nights").list
  assert.ok(list[0].note.startsWith(`${EVENT.title} (${EVENT.venue.name}`) && list[0].note.endsWith("; and 2 more"))
  assert.equal(list[1].note, "nothing listed")
  const busy = night("2027-01-09", 9)
  busy.events.push({ ...busy.events[0], title: "Late Show", start_at: "2027-01-09T23:30:00+01:00" })
  const shown = build(night("2027-01-16", 1), busy).sections.find(({ heading }) => heading === "On the other nights").list[0].note
  assert.ok(shown.startsWith("Late Show ("), "the evening is not what is cut from a long list")
  assert.ok(sections.at(-1).text.startsWith(`${EVENT.venue.name}. A place you know`))
})

test("a choice between two nights reads only those two and says what tells them apart", () => {
  const options = { date: "2027-01-16", or: "2027-01-23" }
  assert.deepEqual(report.windows({ options, today: "2027-01-04" }).map(({ from }) => from), ["2027-01-16", "2027-01-23"])
  assert.throws(() => report.windows({ options: { ...options, or: "2027-01-01" }, today: "2027-01-04" }), /has passed/)
  assert.throws(() => report.windows({ options: { ...options, or: options.date }, today: "2027-01-04" }), /same night/)
  const on = (day, ...places) => ({ ...night(day, 0), events: places.map((name) => ({ ...EVENT, status: "scheduled", start_date: day, title: `At ${name}`, venue: { id: null, name } })) })
  const pair = (...windows) => report.build({ reading: { read_on: "2027-01-04", windows }, options })
  const { answer, sections } = pair(on("2027-01-16", "Dock", "Fern"), on("2027-01-23", "Dock", "Plum"))
  assert.equal(
    answer,
    "The number of events does not decide it: 2 on Saturday 16 January and 2 on Saturday 23 January. Look at who is on. Only on Saturday 16 January: Fern. Only on Saturday 23 January: Plum.",
  )
  assert.deepEqual(sections[1].table.rows.map(([place]) => place), ["Fern", "Plum", "Dock"])
  assert.equal(sections[1].table.rows[0][2], "nothing listed")
  assert.match(pair(on("2027-01-16", "Dock"), on("2027-01-23", "Dock", "Plum", "Fern")).answer, /^Saturday 16 January is the quieter night: 1 event, against 3 on Saturday 23 January\./)
  assert.match(pair(on("2027-01-16", "Dock"), { ...on("2027-01-23"), complete: false }).answer, /^Saturday 16 January has 1 event listed\.$/)
})

test("two nights that are far apart are not compared by number: fewer events are listed for the later one", () => {
  const { answer } = report.build({ reading: { read_on: "2027-01-04", windows: [night("2027-01-16", 9), night("2027-02-27", 0)] }, options: { date: "2027-01-16", or: "2027-02-27" } })
  assert.match(answer, /^The number of events can't decide this yet: Saturday 27 February is 42 days later than Saturday 16 January, .* So far there are 0, against 9\./)
})
