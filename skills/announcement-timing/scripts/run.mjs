#!/usr/bin/env node
// Runs this skill's report: reads the events, builds the report, writes it as Markdown and HTML with
// the events themselves beside it.
// What the report is about is in report.mjs. This file is the same in every Prompt Data skill.

import { createHash } from "node:crypto"
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { parseArgs, parseEnv } from "node:util"
import { toCsv } from "./csv.mjs"
import { addDays, isDay, longDay, placesWithout, plural } from "./events.mjs"
import { BILLING, mostPerEvent, readCities, readWindows, Stop } from "./prompt-data.mjs"
import { toHtml, toMarkdown } from "./render.mjs"

/** What one run may cost unless the person says otherwise: a new organisation's free credits. */
const MOST_CREDITS = 100

const COMMON = {
  city: { about: "The city, by name", required: true, example: "amsterdam" },
  category: { about: "Only this kind of event, from the list below" },
  search: { about: "Only events with these words in the title, the place, the genre or the kind, like techno" },
  "max-credits": { about: "The most this run may cost, 1 credit for each event you have not paid for in the last 30 days", fallback: String(MOST_CREDITS) },
}
/** Every kind of event there is. The one list: the documents point to --help. */
const CATEGORIES =
  "music (all of club_nights, pop_rock, jazz_world, classical_opera), stage, comedy, art_exhibitions, film, " +
  "talks_ideas, workshops, food_drink, markets, live_sport, get_active, kids_family, outdoors, wellness, games_social, cars"
const SWITCHES = {
  cities: "List every city and how many events it has to come. Free",
  sample: "Use made-up events: no key, no cost",
  "dry-run": "Say what would be read, the most it can cost and the credits you have. Free",
  help: "Show this",
}

function help(report) {
  const flags = { ...report.options, ...COMMON }
  const line = (name, about) => `  --${name.padEnd(14)} ${about}`
  return [
    `${report.title}: ${report.about}`,
    "",
    ...Object.entries(flags).map(([name, { about, fallback, required }]) =>
      line(name, about + (required ? " (required)" : "") + (fallback ? ` (default ${fallback})` : "")),
    ),
    ...Object.entries(SWITCHES).map(([name, about]) => line(name, about)),
    "",
    `Kinds of event: ${CATEGORIES}`,
    "Few sources state a genre: for a techno night, --category club_nights finds far more than --search techno.",
    "",
  ].join("\n")
}

function readOptions(report, argv) {
  const flags = { ...report.options, ...COMMON }
  const spec = Object.fromEntries([
    ...Object.entries(flags).map(([name, { on }]) => [name, { type: on ? "boolean" : "string" }]),
    ...Object.keys(SWITCHES).map((name) => [name, { type: "boolean" }]),
  ])
  let parsed
  try {
    parsed = parseArgs({ args: argv, options: spec, tokens: true })
  } catch (error) {
    throw new Stop(`${error.message}\nAdd --help for the options.`)
  }
  const given = parsed.values
  const names = parsed.tokens.map(({ name }) => name)
  const twice = names.find((name, at) => names.indexOf(name) !== at)
  if (twice) throw new Stop(`--${twice} was given twice. Give it once, and run this again for the other.`)
  const blank = names.find((name) => String(given[name]).trim() === "")
  if (blank) throw new Stop(`--${blank} is empty. Give it a value, or leave it out.`)
  for (const [name, { day, required, example }] of Object.entries(flags)) {
    if (required && !given.sample && given[name] === undefined) throw new Stop(`--${name} is needed, like --${name} ${example}.`)
    if (day && given[name] !== undefined && !isDay(given[name])) throw new Stop(`--${name} takes a day, like 2027-01-23.`)
  }
  const options = { ...given }
  for (const [name, { fallback }] of Object.entries(flags)) options[name] ??= fallback
  const credits = Number(options["max-credits"])
  if (!Number.isInteger(credits) || credits < 1) throw new Stop("--max-credits takes a whole number from 1.")
  return { ...options, "max-credits": credits }
}

/** The folder of this question's readings: one file a day, so tomorrow can be compared with today. */
function readingsFolder(report, options, cwd) {
  const asked = [...Object.keys(report.options), "city", "category", "search"].map((name) => [name, options[name]])
  const id = createHash("sha256").update(JSON.stringify(Object.fromEntries(asked))).digest("hex").slice(0, 10)
  return join(cwd, "prompt-reports", report.name, "readings", id)
}

const inFileName = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}.]+/gu, "-")
/** What a report is called: everything that was asked, and the day it was read, so no report replaces another. */
function reportName(report, options, { from, to }, today) {
  const own = Object.entries(report.options)
    .filter(([name, { day }]) => options[name] !== undefined && !(day && [from, to].includes(options[name])))
    .map(([name]) => `${name}-${inFileName(String(options[name]))}`)
  const search = options.search && `search-${inFileName(options.search)}`
  return [options.city, options.category, search, from, to === from ? undefined : to, ...own, "read", today].filter(Boolean).join("-")
}
const readJson = (path) => JSON.parse(readFileSync(path, "utf8"))

/**
 * A partly read window says nothing about the days that were not reached, and the day it stopped
 * on may be half read. Those days are left out, unless that would leave nothing.
 */
function wholeDays(window) {
  const last = window.events.at(-1)?.start_date
  if (window.complete || last === undefined) return { ...window, through: window.complete ? window.to : null }
  const through = addDays(last, -1)
  const events = window.events.filter((event) => event.start_date <= through)
  return events.length === 0 ? { ...window, through: null } : { ...window, through, events, held: window.events.length - events.length }
}

/** Why the report is not complete and which days it lacks, or nothing when it is. */
function gaps(windows, stopped, most) {
  const partial = windows.filter((window) => !window.complete)
  if (partial.length === 0) return undefined
  const days = partial.map(({ from, to, through, place, held }) => {
    const span = (place ? `${place}, ` : "") + (from === to ? longDay(from) : `${longDay(from)} to ${longDay(to)}`)
    if (through === null) return `${span}: not fully read`
    return `${span}: read up to ${longDay(through)}, and ${plural(held, "event")} of the next day ${held === 1 ? "is" : "are"} only in the CSV file`
  })
  const why = stopped.failure
    ? `This is not complete. ${stopped.failure}`
    : stopped.remaining !== null && stopped.remaining < most
      ? `Your credits ran out, so this is not complete.${stopped.remaining > 0 ? ` You have ${stopped.remaining} left, and the next event can cost ${most}.` : ""} Buy credits at ${BILLING} and run this again for the rest.`
      : "This is not complete: it reached the most it may cost. Run it again with a higher --max-credits for the rest."
  return `${why} ${days.join("; ")}. What you paid for stays free to read for 30 days, so you pay only for the rest.`
}

const placeOf = ({ name, country }) => `${name}, ${countryName(country)}`
const countryName = (code) => new Intl.DisplayNames("en", { type: "region" }).of(code)
function kindOf({ category, search }) {
  const kind = category ? `Only ${category.replaceAll("_", " ")}` : "Every kind of event"
  return kind + (search ? ` with "${search}"` : "")
}

/** A name as people type it: "Den Haag", "denhaag" and "DEN HAAG" are the same. */
const plain = (name) => name.normalize("NFD").replace(/[^\p{L}\p{N}]/gu, "").toLowerCase()

/** The city that was asked for. Another spelling is for the person or their assistant to choose, not guessed here. */
function findCity(cities, asked) {
  if (cities.length === 0) throw new Stop(NO_CITIES)
  const city = cities.find(({ key, name }) => [key, name].some((known) => plain(known) === plain(asked)))
  if (!city) {
    throw new Stop(`"${asked}" is not one of the cities. A smaller place is listed under its region. For more than one city, run this once for each.\n\n${listCities(cities)}`)
  }
  if (city.events === 0) throw new Stop(`Prompt Data has no events to come in ${city.name}. --cities shows where it does.`)
  return city
}

const NO_CITIES = "Prompt Data has no events to give out in any city yet."
function listCities(cities) {
  if (cities.length === 0) return `${NO_CITIES}\n`
  const [none, some] = [cities.filter(({ events }) => events === 0), cities.filter(({ events }) => events > 0)]
  const byCountry = [...Map.groupBy(some, ({ country }) => countryName(country))].sort(([a], [b]) => a.localeCompare(b))
  const line = ([country, group]) =>
    `${country}: ${group.map(({ name, events }) => `${name} (${events})`).sort().join(", ")}`
  const empty = none.length > 0 ? `No events yet: ${none.map(({ name }) => name).sort().join(", ")}\n` : ""
  return `Cities, with the number of events to come. Use the name with --city. A smaller place is under its region.\n\n${byCountry.map(line).join("\n")}\n${empty}`
}

/**
 * The key from the environment, or else from a .env file in the person's folder. Only the key is
 * taken from that file, so it cannot send the key to another address.
 */
function withKey(env, cwd) {
  const file = join(cwd, ".env")
  if (env.PROMPT_API_KEY || !existsSync(file)) return env
  return { ...env, PROMPT_API_KEY: parseEnv(readFileSync(file, "utf8").replace(/^\uFEFF/, "")).PROMPT_API_KEY }
}

/** The day it is now in a timezone. */
const dayIn = (timeZone, now) => new Intl.DateTimeFormat("sv-SE", { timeZone }).format(now)

/** Builds the finished report from readings, oldest first. */
function compose(report, readings, options, city, stopped) {
  const whole = readings.map((reading) => ({ ...reading, windows: reading.windows.map(wholeDays) }))
  const now = whole.at(-1)
  const built = report.build({ reading: now, earlier: whole.slice(0, -1), options })
  const events = now.windows.flatMap((window) => window.events)
  const places = now.windows.flatMap(({ q, place }) => (q ? place : []))
  const nothing = ["No events are listed for this question.", ...placesWithout(events, places, now.windows, options).said].join(" ")
  const found = events.length > 0 ? built : { answer: nothing, sections: [], limits: [] }
  const credit = [...new Set(events.map(({ source }) => source.attribution ?? source.name))].sort()
  const origin = !city
    ? "Made-up sample events: the places, prices and dates are invented."
    : `Events: Prompt Data, read on ${now.read_on}. Sources: ${credit.join(", ") || "none"}.`
  return {
    title: report.title,
    scope: city ? `${placeOf(city)}. ${kindOf(options)}.` : "A made-up city, to show what this report looks like.",
    ...found,
    notice: gaps(now.windows, stopped, mostPerEvent(report.include?.(options))),
    limits: [
      ...found.limits,
      ...(options.search ? ["Words are looked for in titles, places and genres. Many sources state no genre, so a search by genre misses events. A kind of event finds more."] : []),
      "It covers the listings Prompt Data holds, which is not everything on in the city.",
    ],
    footer: `${origin} Made with ${report.name}.`,
  }
}

export async function run({ report, argv, env, cwd, fetch, now, out, sample }) {
  if (argv.includes("--help")) return out(help(report))
  const io = { env: withKey(env, cwd), fetch, agent: `${report.name} (Prompt Data skill)` }
  if (argv.includes("--cities")) return out(listCities((await readCities(io)).cities))
  const options = readOptions(report, argv)
  let readings
  let city
  let name = "sample"
  let stopped
  let spent = "Nothing was charged."
  if (options.sample) {
    if (options["dry-run"]) return out("Would use the made-up sample events. No key is needed and nothing is charged.\n")
    const example = readJson(sample)
    readings = example.readings
    Object.assign(options, example.options)
  } else {
    const { cities, remaining: balance } = await readCities(io)
    city = findCity(cities, options.city)
    options.city = city.key
    const today = dayIn(city.timezone, now)
    const windows = report
      .windows({ options, today, city, cities })
      .map((window) => ({ ...window, events: [], next: null, complete: false }))
    const include = report.include?.(options)
    const most = mostPerEvent(include)
    if (options["max-credits"] < most) throw new Stop(`One event can cost ${most} credits here, with the extras that were asked for. Set --max-credits to at least ${most}.`)
    const question = { market: city.key, category: options.category, q: options.search, include }
    if (options["dry-run"]) {
      const spans = windows.toSorted((a, b) => a.from.localeCompare(b.from)).map(({ from, to }) => (from === to ? from : `${from} to ${to}`))
      const places = windows.flatMap(({ place }) => place ?? [])
      const days = [...new Set(spans)].join(", ") + (places.length > 0 ? ` in ${places.join(", ")}` : "")
      return out(
        `${placeOf(city)}. ${kindOf(options)}. Would read ${days}.\n` +
          (most > 1 ? `An event costs up to ${most} credits here, with the extras that were asked for. ` : "") +
          `It stops at ${plural(options["max-credits"], "credit")}. It can be fewer: how many events there are is not known before reading, and what you paid for in the last 30 days is free.\n` +
          (balance === null ? "" : `You have ${plural(balance, "credit")}.\n`),
      )
    }
    const folder = readingsFolder(report, options, cwd)
    mkdirSync(folder, { recursive: true })
    stopped = await readWindows(windows, question, options["max-credits"], io)
    const { charged, remaining } = stopped
    spent = `${plural(charged, "credit")} charged${remaining === null ? "" : `, ${remaining} left`}.`
    // Written beside the old file and then put in its place, so a run that is cut off never leaves
    // half a file in the history.
    const file = join(folder, `${today}.json`)
    writeFileSync(`${file}.new`, JSON.stringify({ read_on: today, windows }))
    renameSync(`${file}.new`, file)
    readings = readdirSync(folder)
      .filter((name) => /^\d{4}-\d{2}-\d{2}\.json$/.test(name) && name <= `${today}.json`)
      .sort()
      .map((name) => readJson(join(folder, name)))
    name = reportName(report, options, windows[0], today)
  }
  const finished = compose(report, readings, options, city, stopped)
  const folder = join(cwd, "prompt-reports", report.name)
  mkdirSync(folder, { recursive: true })
  const markdown = toMarkdown(finished)
  writeFileSync(join(folder, `${name}.md`), markdown)
  writeFileSync(join(folder, `${name}.html`), toHtml(finished))
  // All that was read, also what the report leaves out: it was paid for.
  const events = readings.at(-1).windows.flatMap((window) => window.events)
  let data = ""
  if (events.length > 0) {
    writeFileSync(join(folder, `${name}.csv`), toCsv(events))
    data = `\nThe ${plural(new Set(events.map(({ id }) => id)).size, "event")} themselves, for a spreadsheet: ${join(folder, name)}.csv (price_amount is in cents)`
  }
  out(`${markdown}\n---\n${spent}\nSaved: ${join(folder, name)}.md and .html${data}\n`)
}

const started = process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href
if (started) {
  const { default: report } = await import("./report.mjs")
  try {
    await run({
      report,
      argv: process.argv.slice(2),
      env: process.env,
      cwd: process.cwd(),
      fetch: globalThis.fetch,
      now: new Date(),
      out: (text) => process.stdout.write(text),
      sample: fileURLToPath(new URL("../assets/sample.json", import.meta.url)),
    })
  } catch (error) {
    // A folder or file that cannot be used is the person's to fix too. Anything else is a bug.
    if (!(error instanceof Stop) && !error.syscall) throw error
    process.stderr.write(`${error.message}\n`)
    process.exitCode = 1
  }
}
