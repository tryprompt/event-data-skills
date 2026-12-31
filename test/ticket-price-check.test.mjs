import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import report from "../skills/ticket-price-check/scripts/report.mjs"

const sample = JSON.parse(readFileSync(new URL("../skills/ticket-price-check/assets/sample.json", import.meta.url), "utf8"))
const EVENT = { ...sample.readings[0].windows[0].events[0], status: "scheduled", start_date: "2027-01-09", genres: ["rock"] }
let made = 0
const priced = (amount, more = {}) => ({ ...EVENT, id: String(made++), format: "concert", price: { amount, currency: "EUR", qualifier: "exact" }, venue: { id: null, name: "Heron Stage" }, ...more })
const at = (name) => ({ venue: { id: null, name } })
const build = (events, options = { like: "Heron Stage" }, more = {}) =>
  report.build({ reading: { read_on: "2027-01-04", windows: [{ from: "2027-01-04", to: "2027-01-31", events, ...more }] }, options })
const FIVE = [1000, 1500, 2000, 2500, 3000].map((amount) => priced(amount))

test("it says where your price stands, and what it is compared with", () => {
  assert.equal(
    build(FIVE, { like: "Heron Stage", price: "24.50" }).answer,
    "€24.50 is a normal price at Heron Stage. Heron Stage: 5 concerts from €10 to €30, with €20 in the middle.",
  )
  const stands = (price) => /^\S+ is (.*) at Heron Stage\. Heron/.exec(build(FIVE, { like: "Heron Stage", price }).answer)[1]
  assert.deepEqual(
    ["9", "12", "20", "28", "31"].map(stands),
    ["lower than all of them", "on the low side", "a normal price", "on the high side", "higher than all of them"],
  )
})

test("a club and an arena are never one price: each place is judged by itself", () => {
  const arena = [5000, 5500, 6000, 7000, 9000].map((amount) => priced(amount, at("Big Dome")))
  const { answer } = build([...FIVE, ...arena, priced(2000, at("Side Door"))], { like: "Heron Stage, Big Dome, Side Door", price: "45" })
  assert.equal(
    answer,
    "€45 is higher than all of them at Heron Stage and lower than all of them at Big Dome. Heron Stage: 5 concerts from €10 to €30, with €20 in the middle. " +
      "Big Dome: 5 concerts from €50 to €90, with €60 in the middle. Too few to judge: Side Door (1).",
  )
})

test("a place with only another kind of event is not called a place without prices", () => {
  const film = priced(1250, { ...at("Film House"), format: "screening" })
  const { answer } = build([...FIVE, film], { like: "Heron Stage, Film House", price: "20" })
  assert.match(answer, /Only concerts are compared, because most events here are: 1 event of another kind is left out, also everything at Film House\. Choose a kind/)
  assert.doesNotMatch(answer, /No price is stated/)
})

test("a place that was not read, not found or states no price is said to be so", () => {
  const window = (place, events, complete = true) => ({ from: "2027-01-04", to: "2027-01-31", place, events, complete, through: complete ? "2027-01-31" : null })
  const windows = [window("Heron Stage", FIVE), window("Hall X", [priced(1, { ...at("Hall X"), price: null })]), window("Typo", []), window("Big Dome", [], false)]
  const { answer, sections } = report.build({ reading: { read_on: "2027-01-04", windows }, options: { like: "Heron Stage, Hall X, Typo, Big Dome" } })
  assert.match(answer, /No price is stated at Hall X\. Not read: Big Dome\. Nothing was found at Typo: check/)
  assert.match(sections[0].text, /^The part that was read:/)
})

test("only the places that were named are read and compared, and every event is shown with yours among them", () => {
  const like = "Heron Stage, Side Door"
  assert.deepEqual(report.windows({ options: { like }, today: "2027-01-04" }).map(({ q, to }) => [q, to]), [["Heron Stage", "2027-02-14"], ["Side Door", "2027-02-14"]])
  assert.throws(() => report.windows({ options: { like: "a,b,c,d,e,f,g,h,i" }, today: "2027-01-04" }), /at most 8/)
  const { sections } = build([...FIVE, priced(9900, at("Big Dome"))], { like, price: "24" })
  assert.deepEqual(sections[1].table.rows.map(([price]) => price), ["€30", "€25", "€24", "€20", "€15", "€10"])
  assert.match(sections[0].text, /1 at another place/)
})

test("a club night is not compared with a concert, and free, unknown and other currencies are left out aloud", () => {
  const { answer, sections } = build([...FIVE, priced(0), priced(100, { price: null }), priced(1, { format: "club night" }), priced(99900, { price: { amount: 99900, currency: "GBP", qualifier: "exact" } })])
  assert.match(answer, /^Heron Stage: 5 concerts from €10 to €30/)
  assert.match(sections[0].text, /5 concerts with a price, at 1 place\. Left out: 1 of another kind, 1 without a price, 1 free and 1 in another currency\./)
})

test("an event that two places both found counts once", () => {
  const windows = [0, 1].map(() => ({ from: "2027-01-04", to: "2027-01-31", events: FIVE }))
  assert.match(report.build({ reading: { read_on: "2027-01-04", windows }, options: { like: "Heron Stage" } }).answer, /^Heron Stage: 5 concerts/)
})

test("too few prices give no verdict, but are still shown", () => {
  const { answer, sections } = build(FIVE.slice(1), { like: "Heron Stage", price: "24" })
  assert.match(answer, /^Too few prices were found to say what is normal\. Too few to judge: Heron Stage \(4\)\./)
  assert.equal(sections[1].table.rows.length, 5)
})

test("a price that is not an amount is refused before anything is read", () => {
  assert.throws(() => report.windows({ options: { price: "cheap" }, today: "2027-01-04" }), /--price/)
})

test("a currency without cents is counted in whole units", () => {
  const yen = [1000, 1500, 2000, 2500, 3000].map((amount) => priced(amount, { price: { amount, currency: "JPY", qualifier: "exact" } }))
  assert.match(build(yen, { like: "Heron Stage", price: "2100" }).answer, /^JP¥2,100 is a normal price/)
})

test("a reading that stopped early names only the days it reached", () => {
  const text = (through) => build(FIVE, undefined, { through }).sections[0].text
  assert.match(text("2027-01-12"), /^Monday 4 January to Tuesday 12 January: 5 concerts/)
  assert.match(text(null), /^The part that was read: 5 concerts/)
})
