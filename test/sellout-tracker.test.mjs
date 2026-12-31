import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import report from "../skills/sellout-tracker/scripts/report.mjs"

const sample = JSON.parse(readFileSync(new URL("../skills/sellout-tracker/assets/sample.json", import.meta.url), "utf8"))
const EVENT = {
  ...sample.readings[0].windows[0].events[0], id: "a", title: "A", status: "scheduled", availability: "on_sale",
  start_date: "2027-01-15", price: { amount: 2000, currency: "EUR", qualifier: "exact" },
}
const on = (read_on, ...events) => ({ read_on, windows: [{ events }] })
const whatChanged = (...readings) => {
  const { sections } = report.build({ reading: readings.at(-1), earlier: readings.slice(0, -1) })
  return sections.filter(({ table }) => table).flatMap(({ table }) => table.rows.map((row) => row.at(-1)))
}

test("the first reading has nothing to compare", () => {
  const { answer } = report.build({ reading: on("2027-01-04", EVENT), earlier: [] })
  assert.match(answer, /first reading/)
})

test("it reports what sold out, was called off, moved or changed price", () => {
  const after = (values) => whatChanged(on("2027-01-04", EVENT), on("2027-01-05", { ...EVENT, ...values }))
  assert.deepEqual(after({ availability: "sold_out" }), ["sold out"])
  assert.deepEqual(after({ status: "cancelled" }), ["cancelled"])
  assert.deepEqual(after({ start_date: "2027-01-16" }), ["moved to Saturday 16 January"])
  assert.deepEqual(after({ price: { ...EVENT.price, amount: 2500 } }), ["price €20, now €25"])
  assert.deepEqual(after({}), [])
})

test("what a source stops stating for a while is neither lost nor told twice", () => {
  const through = (first, last) => whatChanged(on("2027-01-04", { ...EVENT, ...first }), on("2027-01-05", { ...EVENT, price: null, availability: null }), on("2027-01-06", { ...EVENT, ...last }))
  assert.deepEqual(through({}, { price: { ...EVENT.price, amount: 2500 } }), ["price €20, now €25"])
  assert.deepEqual(through({ availability: "sold_out" }, { availability: "sold_out" }), [])
  assert.deepEqual(through({ availability: "sold_out" }, { availability: "on_sale" }), ["tickets again"])
})

test("a price or status that becomes unknown is not a change", () => {
  assert.deepEqual(whatChanged(on("2027-01-04", EVENT), on("2027-01-05", { ...EVENT, price: null, availability: null })), [])
})

test("a change is told as new once, and is history after that", () => {
  const sold = { ...EVENT, availability: "sold_out" }
  const { answer, sections } = report.build({
    reading: on("2027-01-06", sold), earlier: [on("2027-01-04", EVENT), on("2027-01-05", sold)],
  })
  assert.match(answer, /^0 changes noticed on Wednesday 6 January/)
  assert.equal(sections[0].heading, "Before that")
})
