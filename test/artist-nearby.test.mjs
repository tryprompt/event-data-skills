import assert from "node:assert/strict"
import { mkdtempSync, readFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import report from "../skills/artist-nearby/scripts/report.mjs"
import { run } from "../skills/artist-nearby/scripts/run.mjs"

const sample = JSON.parse(readFileSync(new URL("../skills/artist-nearby/assets/sample.json", import.meta.url), "utf8"))
const EVENT = { ...sample.readings[0].windows[0].events[0], status: "scheduled", end_date: null, extras: [], lineup: undefined }
const CITIES = [
  { key: "tokyo", name: "Tokyo", country: "JP", timezone: "Asia/Tokyo", lat: 35.68, lon: 139.69, events: 9 },
  { key: "utrecht", name: "Utrecht", country: "NL", timezone: "Europe/Amsterdam", lat: 52.09, lon: 5.12, events: 9 },
  { key: "leiden", name: "Leiden", country: "NL", timezone: "Europe/Amsterdam", lat: 52.16, lon: 4.49, events: 0 },
  { key: "amsterdam", name: "Amsterdam", country: "NL", timezone: "Europe/Amsterdam", lat: 52.37, lon: 4.9, events: 9 },
  { key: "groningen", name: "Groningen", country: "NL", timezone: "Europe/Amsterdam", lat: 53.22, lon: 6.57, events: 9 },
]
const ask = { date: "2027-01-23", days: "3", within: "250" }
const windows = (options, today = "2027-01-04") => report.windows({ options: { ...ask, ...options }, today, city: CITIES[3], cities: CITIES })
const show = (title, start_date, more = {}) => ({ ...EVENT, title, start_date, ...more })
const performer = (name, more = {}) => ({ name, day: null, starts_at: null, room: null, cancelled: false, ...more })
const window = (place, km, events, more = {}) => ({ from: "2027-01-20", to: "2027-01-26", market: place, place, km, complete: true, events, ...more })
const build = (windows, options = {}) => report.build({ reading: { read_on: "2027-01-04", windows }, options: { ...ask, ...options } })
const names = (built, heading) => built.sections.find((section) => section.heading.startsWith(heading))?.table.rows.map(([name]) => name)

test("it reads your city first, then the nearest that have events, and never the past", () => {
  assert.deepEqual(windows({}).map(({ market }) => market), ["amsterdam", "utrecht", "groningen"])
  assert.deepEqual(windows({ within: "60" }).map(({ market, km }) => [market, km]), [["amsterdam", 0], ["utrecht", 35]])
  assert.deepEqual(windows({}, "2027-01-22").map(({ from, to }) => `${from} ${to}`)[0], "2027-01-22 2027-01-26")
  assert.throws(() => windows({}, "2027-01-24"), /has passed/)
  for (const wrong of [{ days: "15" }, { days: "0" }, { within: "far" }, { within: "1.5" }]) assert.throws(() => windows(wrong), /takes a whole number/)
})

test("who plays nearby is told apart from who plays that night, and who is in town already", () => {
  const built = build([
    window("Amsterdam", 0, [show("In Town", "2027-01-21")]),
    window("Utrecht", 35, [show("Björk", "2027-01-22"), show("Busy", "2027-01-24"), show("In Town", "2027-01-24")]),
    window("Groningen", 147, [show("BUSY", "2027-01-23"), show("Later", "2027-01-26"), show("Bjork", "2027-01-25"), show("Gone", "2027-01-22", { status: "cancelled" })]),
  ])
  assert.deepEqual(names(built, "Nearby"), ["Björk", "Later"])
  assert.deepEqual(names(built, "Already in Amsterdam"), ["In Town"])
  assert.deepEqual(built.sections.find(({ heading }) => heading.startsWith("Already")).table.rows[0].slice(1, 3), ["2 days before", "Amsterdam"])
  assert.equal(built.sections.find(({ heading }) => heading.startsWith("Taken on")).text, "Busy.")
  assert.equal(
    built.answer,
    "2 names play near Amsterdam around Saturday 23 January, with no show found on the night itself. The closest is Björk, in Utrecht (35 km) 1 day before. 1 name already plays in Amsterdam itself.",
  )
})

test("it never calls an artist free, and says when the night was not read to its end", () => {
  const near = [show("Someone", "2027-01-22")]
  const part = build([window("Amsterdam", 0, []), window("Utrecht", 35, near, { complete: false, through: "2027-01-22" })])
  assert.match(part.answer, /in the part that was read/)
  const late = [show("Someone", "2027-01-23")]
  assert.match(build([window("Amsterdam", 0, late), window("Utrecht", 35, [])]).answer, /^Nobody was found who plays/)
  assert.match(build([window("Amsterdam", 0, late)]).answer, /^No other city within 250 km has events to read/)
  assert.match(part.limits[0], /does not mean free/)
})

test("an artist who is in town already is an answer, not nobody", () => {
  const home = window("Amsterdam", 0, [show("In Town", "2027-01-21")])
  const start = "1 name already plays in Amsterdam around Saturday 23 January, with no show found on the night itself. The closest is In Town, 2 days before."
  assert.equal(build([home, window("Utrecht", 35, [show("In Town", "2027-01-24")])]).answer, start)
  assert.ok(build([home]).answer.startsWith(`${start} No other city`))
})

test("a title on the night that holds the name counts as a show that night", () => {
  const built = build([
    window("Amsterdam", 0, []),
    window("Utrecht", 35, [show("Froukje", "2027-01-22"), show("Joost live", "2027-01-24"), show("Joosten", "2027-01-24")]),
    window("Groningen", 147, [show("FROUKJE + support", "2027-01-23"), show("Joost", "2027-01-23")]),
  ], { category: "music" })
  assert.deepEqual(names(built, "Nearby"), ["Joosten"])
  assert.ok(built.limits.some((limit) => limit.includes("another kind that night")))
})

test("a city the credit limit did not reach is not told as a city where nobody plays", () => {
  const unread = { complete: false, through: null }
  const built = build([
    window("Amsterdam", 0, [show("Someone", "2027-01-20", { status: "cancelled" })], { complete: false, through: "2027-01-20" }),
    window("Utrecht", 35, [], unread),
  ])
  assert.match(built.answer, /^Nobody was found in the part that was read who plays/)
  assert.equal(built.sections.at(-1).text, "Amsterdam (1 event, read up to Wednesday 20 January); Utrecht, 35 km (not read).")
})

test("a show that may be on the night itself is never told as a night without a show", () => {
  const run = { end_date: "2027-01-24", extras: ["lineup"] }
  const built = build([
    window("Amsterdam", 0, []),
    window("Utrecht", 35, [
      show("Big Fest", "2027-01-22", run),
      show("Bill", "2027-01-22", { ...run, lineup: [performer("Some Day")] }),
      show("Club", "2027-01-25", { extras: ["lineup"], lineup: [performer("Some Day")] }),
      show("Early Run", "2027-01-20", { end_date: "2027-01-22" }),
    ]),
  ], { "line-ups": true })
  assert.deepEqual(names(built, "Nearby"), ["Early Run"])
  assert.match(built.answer, /1 day before\.$/)
  assert.equal(built.sections.find(({ heading }) => heading.startsWith("Taken on")).text, "Big Fest.")
  assert.ok(built.limits.some((limit) => limit.startsWith("1 name at festivals")))
  assert.ok(built.limits.some((limit) => limit.startsWith("A name taken from a title")), "an event without a line-up still gives its title")
})

test("a bought line-up gives the names, without the cancelled and those with no day", () => {
  const lineup = [performer("One"), performer("Off", { cancelled: true })]
  const festival = [performer("Friday Act", { day: "2027-01-22" }), performer("Some Day")]
  const built = build([
    window("Amsterdam", 0, []),
    window("Utrecht", 35, [
      show("Late Shift", "2027-01-24", { extras: ["lineup"], lineup }),
      show("Festival", "2027-01-22", { end_date: "2027-01-24", extras: ["lineup"], lineup: festival }),
    ]),
  ], { "line-ups": true })
  assert.deepEqual(names(built, "Nearby"), ["Friday Act", "One"])
  assert.ok(built.limits.some((limit) => limit.startsWith("1 name at festivals")))
  const unbought = build([window("Utrecht", 35, [show("Late Shift", "2027-01-24", { extras: ["lineup"], lineup: null })])])
  assert.ok(unbought.limits.some((limit) => limit.startsWith("1 event has a line-up that was not read")))
})

test("line-ups are asked for only with --line-ups, and a run still never costs more than its limit", async () => {
  const go = async (more = [], max = "20", balance = 100) => {
    const asked = []
    let charged = 0
    const fetch = async (url) => {
      if (url.pathname === "/v1/markets") return Response.json({ data: CITIES, meta: {} }, { headers: { "prompt-credits-remaining": "100" } })
      asked.push(url.searchParams)
      const lineup = url.searchParams.get("include") === "lineup" ? [performer("Somebody")] : null
      const data = Array.from({ length: Number(url.searchParams.get("limit")) }, (_, at) => show("Night", "2027-01-22", { id: `${asked.length}-${at}`, extras: ["lineup"], lineup }))
      const credits = data.length * (lineup ? 3 : 1)
      charged += credits
      return Response.json({ data, meta: { credits, next_cursor: "more" } }, { headers: { "prompt-credits-remaining": String(balance - charged) } })
    }
    let printed = ""
    await run({
      report, argv: ["--city", "amsterdam", "--date", "2027-01-23", "--max-credits", max, ...more], env: { PROMPT_API_KEY: "k" },
      cwd: mkdtempSync(join(tmpdir(), "skill-")), fetch, now: new Date("2027-01-04T12:00:00Z"), out: (text) => (printed += text),
    })
    return { asked, charged, printed }
  }
  const plain = await go()
  assert.equal(plain.charged, 20)
  assert.ok(plain.asked.every((asked) => !asked.has("include")))
  assert.match(plain.printed, /not complete[^]*Amsterdam, /)
  const bought = await go(["--line-ups"])
  assert.ok(bought.charged <= 20 && bought.charged > 17)
  assert.ok(bought.asked.every((asked) => asked.get("include") === "lineup"))
  // Two credits left cannot pay for an event of three: it is the balance that ended it, not the limit.
  assert.match((await go(["--line-ups"], "18", 20)).printed, /Your credits ran out, so this is not complete\. You have 2 left, and the next event can cost 3\. Buy credits at/)
  await assert.rejects(go(["--line-ups"], "2"), /Set --max-credits to at least 3/)
  const dry = await go(["--line-ups", "--dry-run"])
  assert.equal(dry.asked.length, 0)
  assert.match(dry.printed, /in Amsterdam, Utrecht, Groningen\.\nAn event costs up to 3 credits/)
})
