import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import report from "../skills/whats-on-newsletter/scripts/report.mjs"

const sample = JSON.parse(readFileSync(new URL("../skills/whats-on-newsletter/assets/sample.json", import.meta.url), "utf8"))
const EVENT = {
  ...sample.readings[0].windows[0].events[0], genres: ["jazz"], status: "scheduled", availability: null, price: null,
  start_date: "2027-01-05", start_at: "2027-01-05T20:30:00+01:00", first_seen_at: "2026-12-01T09:00:00Z",
}
const notes = (...events) =>
  report
    .build({ reading: { read_on: "2027-01-04", windows: [{ events }] } })
    .sections.flatMap(({ list }) => list.map(({ note }) => note.replace(`${EVENT.venue.name}, jazz, `, "")))

test("it reads the days asked for", () => {
  assert.deepEqual(report.windows({ options: {}, today: "2027-01-04" }), [{ from: "2027-01-04", to: "2027-01-10" }])
  assert.throws(() => report.windows({ options: { from: "2027-01-04", to: "2027-01-01" } }), /--to is before/)
})

test("unknown is said to be unknown, and free only when it is stated", () => {
  assert.deepEqual(notes(EVENT), ["20:30, price not stated"])
  assert.deepEqual(notes({ ...EVENT, start_at: null, price: { amount: 0, currency: "EUR", qualifier: "exact" } }), ["time not stated, free"])
})

test("a day runs in order of time, new events are marked and cancelled ones are gone", () => {
  const early = { ...EVENT, start_at: "2027-01-05T18:00:00+01:00", first_seen_at: "2027-01-02T09:00:00Z" }
  assert.deepEqual(notes(EVENT, early, { ...EVENT, status: "cancelled" }), ["18:00, price not stated, new this week", "20:30, price not stated"])
})

test("a run says when it ends", () => {
  assert.deepEqual(notes({ ...EVENT, end_date: "2027-01-17" }), ["20:30, price not stated, until Sunday 17 January"])
})

test("sold out points to resale, without saying there is any", () => {
  assert.deepEqual(notes({ ...EVENT, availability: "sold_out" }), ["20:30, sold out, look for resale"])
  const { limits } = report.build({ reading: { read_on: "2027-01-04", windows: [{ events: [{ ...EVENT, availability: "sold_out" }] }] } })
  assert.ok(limits.some((limit) => limit.includes("does not know whether resale tickets")))
})

test("it opens with what to look at before it is sent", () => {
  const answer = (...events) => report.build({ reading: { read_on: "2027-01-04", windows: [{ events }] } }).answer
  const free = { ...EVENT, price: { amount: 0, currency: "EUR", qualifier: "exact" } }
  assert.equal(answer(free), "1 event on 1 day, 1 free.")
  assert.equal(answer(free, { ...EVENT, availability: "sold_out", start_at: null }), "2 events on 1 day, 1 free. Look at these before you send: 1 sold out, 1 without a price and 1 without a start time.")
})
