import { addDays, daysBetween, isOn, longDay, plain, plural } from "./events.mjs"
import { EXTRAS, Stop } from "./prompt-data.mjs"

/** The most rows a list shows: a longer one is for narrowing, not for reading. */
const MOST = 40

/** Kilometres between two places on the globe, as the crow flies. */
function distance(a, b) {
  const rad = (degrees) => (degrees * Math.PI) / 180
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2
  return Math.round(12_742 * Math.asin(Math.sqrt(h)))
}

function whole(options, name, most) {
  const number = Number(options[name])
  if (!/^\d+$/.test(options[name]) || number < 1 || number > most) throw new Stop(`--${name} takes a whole number from 1 to ${most}.`)
  return number
}

/** Whether one name holds the other as whole words: "Joost" may well be who plays "Joost live + support". */
function overlap(one, other) {
  const [a, b] = [` ${plain(one)} `, ` ${plain(other)} `]
  return a.includes(b) || b.includes(a)
}

/**
 * Who an event says plays, and on which day. Without a line-up that was bought, the title is all
 * there is: it is on from the first day to the last, so its day is the one closest to `date`. In a
 * run of several days, a name on the bill without a day of its own has no day we can state.
 */
function acts(event, date) {
  const run = event.end_date !== null && event.end_date > event.start_date
  if (!event.lineup) {
    const last = run ? event.end_date : event.start_date
    const day = date < event.start_date ? event.start_date : date > last ? last : date
    return [{ name: event.title, from: "title", day }]
  }
  return event.lineup
    .filter(({ cancelled }) => !cancelled)
    .map(({ name, day }) => ({ name, from: "line-up", day: day ?? (run ? null : event.start_date) }))
}

const closest = (a, b) => Math.abs(a.gap) - Math.abs(b.gap) || a.window.km - b.window.km
/** How much of a city's days was read: one the credit limit never reached is not a city without events. */
function readOf({ complete, through, events }) {
  if (complete) return plural(events.length, "event")
  if (events.length === 0) return "not read"
  return `${plural(events.length, "event")}, ${through ? `read up to ${longDay(through)}` : "not fully read"}`
}
const away = (days) => `${plural(Math.abs(days), "day")} ${days < 0 ? "before" : "after"}`

export default {
  name: "artist-nearby",
  title: "Artist nearby",
  about: "Shows which artists play near your city around your date, and who has no show found on the night itself.",
  options: {
    date: { about: "The night you want to fill", day: true, required: true, example: "2027-01-23" },
    days: { about: "How many days before and after to look, up to 14", fallback: "3" },
    within: { about: "How far away to look, in kilometres", fallback: "250" },
    "line-ups": { about: `Buy the line-ups too, ${EXTRAS.lineup} credits more for each event that has one`, on: true },
  },
  include: (options) => (options["line-ups"] ? ["lineup"] : undefined),
  /** Your own city first, then the nearest: a small credit limit then still covers what is closest. */
  windows({ options, today, city, cities }) {
    const { date } = options
    if (date < today) throw new Stop(`${date} has passed. Pick a night to come.`)
    const days = whole(options, "days", 14)
    const within = whole(options, "within", 1000)
    const first = addDays(date, -days)
    return cities
      .map((other) => ({ other, km: other.key === city.key ? 0 : distance(city, other) }))
      .filter(({ other, km }) => other.key === city.key || (km <= within && other.events > 0))
      .sort((a, b) => a.km - b.km)
      .map(({ other, km }) => ({ from: first < today ? today : first, to: addDays(date, days), market: other.key, place: other.name, km }))
  },
  build({ reading, options: { date, within, category, search } }) {
    const home = reading.windows[0]
    const found = new Map()
    let unbought = 0
    for (const window of reading.windows) {
      for (const event of window.events.filter(isOn)) {
        if (!event.lineup && event.extras?.includes("lineup")) unbought += 1
        for (const { name, from, day } of acts(event, date)) {
          const act = found.get(plain(name)) ?? { name, from, shows: [] }
          act.shows.push({ day, event, window, gap: day && daysBetween(date, day) })
          found.set(plain(name), act)
        }
      }
    }
    const all = [...found.values()]
    const onNight = all.filter(({ shows }) => shows.some(({ day }) => day === date))
    const busy = all.filter((act) => onNight.some(({ name }) => overlap(name, act.name)))
    // A show on a day that is not stated can be on the night itself.
    const undated = all.filter((act) => !busy.includes(act) && act.shows.some(({ day }) => day === null))
    const open = all.filter((act) => !busy.includes(act) && !undated.includes(act))
    /** The acts that have a show `where` says, each with the one closest to the night, and of those the nearest. */
    const ranked = (acts, where) =>
      acts
        .map((act) => ({ ...act, best: act.shows.filter(where).sort(closest)[0] }))
        .filter(({ best }) => best)
        .sort((a, b) => closest(a.best, b.best) || a.name.localeCompare(b.name))
    const here = ranked(open, ({ window }) => window === home)
    const near = ranked(open.filter(({ shows }) => shows.every(({ window }) => window !== home)), () => true)
    // A night that was not read to its end in every city can hide a show.
    const sure = reading.windows.every(({ complete, through }) => complete || (through && through >= date))
    const where = (window) => (window === home ? window.place : `${window.place}, ${window.km} km`)
    const top = near[0]
    const night = longDay(date)
    const read = sure ? "" : " in the part that was read"
    const play = (acts) => `${plural(acts.length, "name")} ${here === acts ? "already " : ""}${acts.length === 1 ? "plays" : "play"}`
    const missing = `with no show found on the night itself${read}`
    const alone = reading.windows.length === 1 ? `No other city within ${within} km has events to read, so this looked in ${home.place} only. It cannot say who is nearby.` : ""
    const answer = top
      ? `${play(near)} near ${home.place} around ${night}, ${missing}. ` +
        `The closest is ${top.name}, in ${top.best.window.place} (${top.best.window.km} km) ${away(top.best.gap)}.` +
        (here.length > 0 ? ` ${play(here)} in ${home.place} itself.` : "")
      : here.length > 0
        ? `${play(here)} in ${home.place} around ${night}, ${missing}. The closest is ${here[0].name}, ${away(here[0].best.gap)}. ${alone}`.trim()
        : alone || `Nobody was found${read} who plays near ${home.place} around ${night} and has no show on the night itself.`
    const cut = (list) => (list.length > MOST ? `The first ${MOST} of ${list.length}. Name a genre or fewer days to see less.` : undefined)
    const row = ({ name, from, best }) => [name, away(best.gap), where(best.window), { text: best.event.title, href: best.event.url }, from]
    const columns = ["Name", "When", "Where", "Show", "Name from"]
    const section = (heading, acts) => (acts.length > 0 ? [{ heading, text: cut(acts), table: { columns, rows: acts.slice(0, MOST).map(row) } }] : [])
    return {
      answer,
      sections: [
        ...section("Nearby, with no show found that night", near),
        ...section(`Already in ${home.place} around then`, here),
        ...(busy.length > 0 ? [{ heading: `Taken on ${night}`, text: `${busy.map(({ name }) => name).sort((a, b) => a.localeCompare(b)).join(", ")}.` }] : []),
        {
          heading: "Where it looked",
          text: reading.windows.map((window) => `${where(window)} (${readOf(window)})`).join("; ") + ".",
        },
      ],
      limits: [
        "No show found does not mean free. A travel day, a private show, a show elsewhere or one that is not announced yet does not appear here. Only the artist's agent knows the calendar.",
        ...(unbought > 0 ? [`${plural(unbought, "event")} ${unbought === 1 ? "has" : "have"} a line-up that was not read, so ${unbought === 1 ? "its title stands" : "their titles stand"} in for the names. --line-ups reads them, for ${EXTRAS.lineup} credits each.`] : []),
        ...(all.some(({ from }) => from === "title") ? ["A name taken from a title can be the name of a night, not of an artist."] : []),
        "Names are compared as they are written. Look for the name on the artist's own site before you write to anyone.",
        "Festivals and other runs are found on their first day only. One that opened before these days is not seen.",
        ...(category ? ["It looked only at the kind of event that was asked for. A show of another kind that night is not seen."] : []),
        ...(search ? ["A search looks at titles, places and genres. It does not find an artist who is only named in a line-up."] : []),
        ...(undated.length > 0 ? [`${plural(undated.length, "name")} at festivals of several days ${undated.length === 1 ? "has" : "have"} no day stated, and ${undated.length === 1 ? "is" : "are"} left out.`] : []),
        "Two artists can share a name, and someone who lives nearby is listed like someone on tour.",
        "Distances are between the middles of the cities, in a straight line.",
      ],
    }
  },
}
