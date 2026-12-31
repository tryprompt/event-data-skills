import { addDays, daysReadIn, eventsOf, isAt, isNarrowed, isOn, listed, longDay, placesIn, placesWithout, plural, time } from "./events.mjs"
import { Stop, windowsAt } from "./prompt-data.mjs"

/** From this hour a start belongs to the evening. */
const EVENING = "17:00"
/** From this hour, something that ends the next day is one night, and not a run of days. */
const NOON = "12:00"

/** The most dates the answer names; with more, it says how many and the tables name them. */
const MOST_NAMED = 3

const byTime = (a, b) => (time(a) ?? "99").localeCompare(time(b) ?? "99")
const isSoldOut = ({ availability }) => availability === "sold_out"
/** The last day it is on. */
const lastDay = (event) => {
  const { start_date, end_date } = event
  if (end_date === null || end_date <= start_date) return start_date
  return time(event) >= NOON && end_date === addDays(start_date, 1) ? start_date : end_date
}
const line = (event) => `${event.title}${isSoldOut(event) ? " (sold out)" : ""}`

export default {
  name: "evening-planner",
  title: "Evening planner",
  about: "Shows which evenings a place near you has something on, when it starts, and which evenings have nothing listed.",
  options: {
    near: { about: "The places near you, with commas between them. Only their events are read and paid for", required: true, example: '"First place, Second place"' },
    from: { about: "The first day (default today)", day: true },
    to: { about: "The last day (default two weeks)", day: true },
  },
  windows({ options, today }) {
    const from = options.from ?? today
    const to = options.to ?? addDays(from, 13)
    if (to < from) throw new Stop("--to is before --from.")
    return windowsAt(placesIn(options.near), { from, to })
  },
  build({ reading, options }) {
    const places = placesIn(options.near)
    const read = eventsOf(reading)
    const near = read.filter((event) => places.some((place) => isAt(event, place)))
    const events = near.filter(isOn).sort(byTime)
    const leftOut = [
      [read.length - near.length, "at another place, found by the same name"],
      [near.length - events.length, "cancelled"],
    ].filter(([count]) => count > 0)
    const evening = events.filter((event) => time(event) >= EVENING)
    const day = events.filter((event) => time(event) !== null && time(event) < EVENING)
    const unknown = events.filter((event) => time(event) === null)
    const group = (some) => [...Map.groupBy(some, ({ start_date }) => start_date)].sort(([a], [b]) => a.localeCompare(b))
    const evenings = group(evening)
    const dates = (some, noun = "evening") => (some.length > MOST_NAMED ? plural(some.length, noun) : listed(some.map(([date]) => longDay(date))))

    const { silent, said } = placesWithout(events, places, reading.windows, options)
    const found = places.filter((place) => !silent.includes(place))
    const where = listed(found.length > 0 ? found : places)
    const show = (event) => line(event) + (found.length > 1 ? ` at ${event.venue.name}` : "")

    // Every other date is accounted for, as far as every place was read. A day event can run into the
    // evening, so only a date with nothing at all is called free.
    const { from, to } = reading.windows[0]
    const readTo = reading.windows.map(({ complete, through }) => (complete ? to : (through ?? ""))).sort()[0]
    const others = { free: [], day: [], unknown: [], run: [] }
    for (let date = from; date <= readTo; date = addDays(date, 1)) {
      const on = events.filter((event) => event.start_date <= date && date <= lastDay(event))
      if (on.some((event) => event.start_date === date && evening.includes(event))) continue
      if (on.length === 0) others.free.push(date)
      else if (on.some((event) => event.start_date === date && time(event) === null)) others.unknown.push(date)
      else if (on.some((event) => lastDay(event) > event.start_date)) others.run.push(date)
      else others.day.push(date)
    }
    const other = (words, some) => (some.length > 0 ? [`${words}: ${some.map(longDay).join(", ")}.`] : [])

    const double = evenings.filter(([, some]) => some.length > 1)
    const top = Math.max(...evenings.map(([, some]) => some.length))
    const fullest = evenings.filter(([, some]) => some.length === top)
    const full = evenings.filter(([, some]) => some.every(isSoldOut))
    const [[usual, most] = []] = [...Map.groupBy(evening, time)].sort(([, a], [, b]) => b.length - a.length)
    const runs = events.filter((event) => lastDay(event) > event.start_date)
    const answer = [
      evenings.length > 0
        ? `Plan for ${plural(evenings.length, "evening")} with something on at ${where}.`
        : unknown.length === 0 && `Nothing that starts in the evening was found at ${where}.`,
      double.length > 0 && (fullest.length > MOST_NAMED
        ? `${double.length === evenings.length ? "All" : double.length} of them have more than one event.`
        : `The fullest ${fullest.length === 1 ? "is" : "are"} ${dates(fullest)}, with ${top} events${fullest.length === 1 ? "" : " each"}.`),
      full.length > 0 && `Everything is sold out on ${dates(full)}.`,
      evenings.length > 0 && `${evening.length === 1 ? "It starts" : `${most.length === evening.length ? "All" : `${most.length} of the ${evening.length}`} start`} at ${usual}.`,
      unknown.length > 0 && `Look up the start time for ${dates(group(unknown), "day")}: something is on at ${listed(places.filter((place) => unknown.some((event) => isAt(event, place))))}, but no time is stated.`,
      runs.length > 0 && `${runs.length === 1 ? "One event runs" : `${runs.length} events run`} for several days: see below.`,
      others.day.length > 0 && `On ${dates(others.day.map((date) => [date]), "day")} something starts earlier in the day: see below.`,
      ...said,
    ].filter(Boolean).join(" ")
    const list = (heading, some) =>
      some.length > 0
        ? [{
            heading,
            list: group(some).flatMap(([date, on]) =>
              on.map((event) => ({
                text: line(event),
                href: event.url,
                note: [longDay(date) + (lastDay(event) > date ? ` to ${longDay(lastDay(event))}` : ""), time(event), event.venue.name].filter(Boolean).join(", "),
              })),
            ),
          }]
        : []
    return {
      answer,
      sections: [
        ...(evenings.length > 0
          ? [{
              heading: "Evenings with something on",
              table: {
                columns: ["Evening", "Starts", "Events", "What is on"],
                rows: evenings.map(([date, some]) => [longDay(date), [...new Set(some.map(time))].join(" and "), some.length, some.map(show).join("; ")]),
              },
            }]
          : []),
        {
          heading: "The other evenings",
          text:
            readTo < from || found.length === 0
              ? "Not known: not every place was read, or nothing was found."
              : `${[
                  ...other(`${isNarrowed(options) ? "Nothing listed that fits your question" : "Nothing listed"} at ${where}`, others.free),
                  ...other("Only something that starts earlier in the day", others.day),
                  ...other("Something on without a start time", others.unknown),
                  ...other("During something that runs for several days", others.run),
                ].join(" ") || "None: every evening has something on."}${readTo < to ? ` It was read up to ${longDay(readTo)}; the evenings after that are not known.` : ""}${isNarrowed(options) ? " Only events that fit your question were read, so something else can be on: ask for every kind of event to see it." : ""}`,
        },
        ...list("On for several days", runs),
        ...list("Start time not stated: look these up", unknown),
        ...list("In the daytime", day),
        ...list("Every evening event, with its link", evening),
        {
          heading: "What this is based on",
          text: `${daysReadIn(reading.windows)}: ${plural(events.length, "event")} at ${where}.${leftOut.length > 0 ? ` Left out: ${listed(leftOut.map(([count, words]) => `${count} ${words}`))}.` : ""}`,
        },
      ],
      limits: [
        "It says what is on, not how many people come or whether they come to you.",
        "Start times only. When something ends is not in it.",
        "An evening with nothing listed can still get an event, or have a private one.",
        "A festival, exhibition or other run that opened before the first day is not in it.",
        ...(evening.some(({ availability }) => availability === null) ? ["Not every event says how tickets are going, so more can be sold out."] : []),
      ],
    }
  },
}
