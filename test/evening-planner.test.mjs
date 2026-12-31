import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import report from "../skills/evening-planner/scripts/report.mjs"

const sample = JSON.parse(readFileSync(new URL("../skills/evening-planner/assets/sample.json", import.meta.url), "utf8"))
const EVENT = { ...sample.readings[0].windows[0].events[0], status: "scheduled", availability: "on_sale", venue: { id: null, name: "Marble Hall · Small Room" } }
let made = 0
const show = (day, hour, more = {}) => ({ ...EVENT, id: String(made++), title: `Show ${made}`, start_date: day, start_at: hour && `${day}T${hour}:00+01:00`, ...more })
const build = (events, more = {}, asked = {}) =>
  report.build({ reading: { read_on: "2027-01-04", windows: [{ from: "2027-01-04", to: "2027-01-07", complete: true, events, ...more }] }, options: { near: "Marble Hall", ...asked } })
const free = ({ sections }) => sections.find(({ heading }) => heading === "The other evenings").text

test("it reads only the places near you", () => {
  assert.deepEqual(
    report.windows({ options: { near: "Marble Hall, Dock Nine" }, today: "2027-01-04" }).map(({ q, from, to }) => [q, from, to]),
    [["Marble Hall", "2027-01-04", "2027-01-17"], ["Dock Nine", "2027-01-04", "2027-01-17"]],
  )
  assert.throws(() => report.windows({ options: { near: " , " }, today: "2027-01-04" }), /Name at least one place/)
})

test("it says which evenings to plan for, which are fullest or sold out, and when they start", () => {
  const found = build([show("2027-01-04", "20:15"), show("2027-01-05", "20:15"), show("2027-01-05", "19:00"), show("2027-01-06", "20:15", { availability: "sold_out" })])
  assert.equal(
    found.answer,
    "Plan for 3 evenings with something on at Marble Hall. The fullest is Tuesday 5 January, with 2 events. Everything is sold out on Wednesday 6 January. 3 of the 4 start at 20:15.",
  )
  assert.deepEqual(found.sections[0].table.rows[1].slice(0, 3), ["Tuesday 5 January", "19:00 and 20:15", 2])
  assert.equal(free(found), "Nothing listed at Marble Hall: Thursday 7 January.")
})

test("the answer names three dates at most, and says how many there are when there are more", () => {
  const twice = (day) => [show(day, "20:15"), show(day, "21:00")]
  const days = ["2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07"]
  assert.match(build(days.flatMap(twice)).answer, /^Plan for 4 evenings with something on at Marble Hall\. All of them have more than one event\. 4 of the 8 start/)
  assert.match(build([...days.slice(0, 3).flatMap(twice), show("2027-01-06", "22:00")]).answer, /The fullest is Wednesday 6 January, with 3 events\./)
  assert.match(build(days.slice(0, 2).flatMap(twice)).answer, /The fullest are Monday 4 January and Tuesday 5 January, with 2 events each\./)
})

test("daytime, cancelled and other places are no evening, and a missing time is never called a free evening", () => {
  const found = build([show("2027-01-04", "12:30"), show("2027-01-05", null), show("2027-01-06", "20:15", { status: "cancelled" }), show("2027-01-07", "20:15", { venue: { id: null, name: "Elsewhere" } })])
  assert.equal(found.answer, "Look up the start time for Tuesday 5 January: something is on at Marble Hall, but no time is stated. On Monday 4 January something starts earlier in the day: see below.")
  assert.equal(free(found), "Nothing listed at Marble Hall: Wednesday 6 January, Thursday 7 January. Only something that starts earlier in the day: Monday 4 January. Something on without a start time: Tuesday 5 January.")
  assert.deepEqual(found.sections.map(({ heading }) => heading), ["The other evenings", "Start time not stated: look these up", "In the daytime", "What this is based on"])
  assert.match(found.sections.at(-1).text, /: 2 events at Marble Hall\. Left out: 1 at another place, found by the same name and 1 cancelled\.$/)
})

test("with one kind of event asked for, no evening is said to have nothing on", () => {
  const found = build([show("2027-01-04", "20:15")], {}, { category: "comedy" })
  assert.match(free(found), /^Nothing listed that fits your question at Marble Hall: Tuesday 5 January, .* something else can be on/)
  assert.match(found.answer, /It starts at 20:15\.$/)
})

test("days that were not read are not called free", () => {
  assert.equal(free(build([show("2027-01-04", "20:15")], { complete: false, through: "2027-01-05" })), "Nothing listed at Marble Hall: Tuesday 5 January. It was read up to Tuesday 5 January; the evenings after that are not known.")
  assert.equal(free(build([show("2027-01-04", "20:15")], { complete: false, through: null })), "Not known: not every place was read, or nothing was found.")
})

test("a place that was not found or not read is never called quiet", () => {
  const window = (place, events, complete = true) => ({ from: "2027-01-04", to: "2027-01-07", place, events, complete, through: complete ? undefined : null })
  const plan = (...windows) => report.build({ reading: { read_on: "2027-01-04", windows }, options: { near: windows.map(({ place }) => place).join(", ") } })
  const typo = plan(window("Marble Hall", [show("2027-01-04", "20:15")]), window("Marbel", []))
  assert.match(typo.answer, /^Plan for 1 evening with something on at Marble Hall\. .* Nothing was found at Marbel: check/)
  const unread = plan(window("Marble Hall", [show("2027-01-04", "20:15")]), window("Dock Nine", [], false))
  assert.match(unread.answer, /Not read: Dock Nine\.$/)
  assert.match(free(unread), /^Not known/)
})

test("something that runs for several days leaves none of them free, and a late night is one evening", () => {
  const found = build([show("2027-01-04", "14:00", { end_date: "2027-01-06" })])
  assert.equal(free(found), "Nothing listed at Marble Hall: Thursday 7 January. During something that runs for several days: Monday 4 January, Tuesday 5 January, Wednesday 6 January.")
  assert.match(found.answer, /One event runs for several days/)
  assert.equal(free(build([show("2027-01-04", "23:00", { end_date: "2027-01-05" })])), "Nothing listed at Marble Hall: Tuesday 5 January, Wednesday 6 January, Thursday 7 January.")
  // One afternoon into the night, not a run of two days.
  assert.match(free(build([show("2027-01-04", "16:00", { end_date: "2027-01-05" })])), /Only something that starts earlier in the day: Monday 4 January\.$/)
})
