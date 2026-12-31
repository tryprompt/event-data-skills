import { addDays, daysBetween, isOn, listed, longDay, plural, price, time, weekday } from "./events.mjs"
import { Stop } from "./prompt-data.mjs"

/** The most names shown for each of the other nights, the latest starts first: enough to see who it is up against. */
const NAMES = 8

/** Two nights this close in number are as busy as each other: a listing more or less decides nothing. */
const aboutAsBusy = (one, other) => Math.abs(one - other) <= Math.max(1, 0.2 * Math.max(one, other))

/** Nights further apart than this are not listed equally far yet. */
const FAR_APART = 14

/** Two nights next to each other, place by place. What is on at a place on one of them only is what tells them apart. */
function sideBySide(nights) {
  const [one, other] = nights
  const places = [...new Set(nights.flatMap(({ events }) => events.map(({ venue }) => venue.name)))].sort((a, b) => a.localeCompare(b))
  const at = (place) => nights.map(({ events }) => events.filter(({ venue }) => venue.name === place))
  const only = (night) => places.filter((place) => at(place).every((events, index) => events.length > 0 === (nights[index] === night)))
  const cell = (events) => {
    const words = events.map((event) => `${time(event) ? `${time(event)} ` : ""}${event.title}${event.availability === "sold_out" ? " (sold out)" : ""}`)
    return events.length === 1 ? { text: words[0], href: events[0].url } : words.join("; ") || "nothing listed"
  }
  const [quiet, busy] = one.events.length <= other.events.length ? [one, other] : [other, one]
  const [soon, late] = one.day < other.day ? [one, other] : [other, one]
  const apart = daysBetween(soon.day, late.day)
  const verdict = apart > FAR_APART
    ? `The number of events can't decide this yet: ${longDay(late.day)} is ${apart} days later than ${longDay(soon.day)}, and fewer events are listed that far ahead. So far there are ${late.events.length}, against ${soon.events.length}.`
    : aboutAsBusy(one.events.length, other.events.length)
    ? `The number of events does not decide it: ${one.events.length} on ${longDay(one.day)} and ${other.events.length} on ${longDay(other.day)}. Look at who is on.`
    : `${longDay(quiet.day)} is the quieter night: ${plural(quiet.events.length, "event")}, against ${busy.events.length} on ${longDay(busy.day)}.`
  const alone = nights.flatMap((night) => (only(night).length > 0 ? [`Only on ${longDay(night.day)}: ${listed(only(night))}.`] : []))
  const rows = [...nights.flatMap(only), ...places.filter((place) => at(place).every(({ length }) => length > 0))]
  return {
    answer: [verdict, ...alone].join(" "),
    section: {
      heading: "The two nights, place by place",
      text: "First the places with something on one of the nights only.",
      table: { columns: ["Place", ...nights.map(({ day }) => longDay(day))], rows: rows.map((place) => [place, ...at(place).map(cell)]) },
    },
  }
}

export default {
  name: "date-clash-checker",
  title: "Date clash checker",
  about: "Shows what else is on the night you want to pick, next to the same weekday in other weeks.",
  options: {
    date: { about: "The night you want to check. Without --or, next to the same weekday in the two weeks before and after", day: true, required: true, example: "2027-01-23" },
    or: { about: "A second night to choose between. Only the two nights are read then", day: true },
  },
  /** The night itself first, so a small credit limit still answers the main question. Then the same
   * weekday two weeks before and after, or the other night that was asked about. */
  windows({ options: { date, or }, today }) {
    for (const day of [date, or]) if (day < today) throw new Stop(`${day} has passed. Pick a night to come.`)
    if (or === date) throw new Stop("Those are the same night. Give two different ones.")
    if (or) return [date, or].map((day) => ({ from: day, to: day }))
    return [0, -7, 7, -14, 14]
      .map((days) => addDays(date, days))
      .filter((day) => day >= today)
      .map((day) => ({ from: day, to: day }))
  },
  build({ reading, options }) {
    const nights = reading.windows
      .filter((window) => window.complete)
      .map(({ from, events }) => ({ day: from, events: events.filter(isOn) }))
      .sort((a, b) => a.day.localeCompare(b.day))
    const asked = reading.windows[0]
    const events = asked.events.filter(isOn)
    const others = nights.filter(({ day }) => day !== asked.from)
    const count = asked.complete ? plural(events.length, "event") : `at least ${plural(events.length, "event")}`
    let answer = `${longDay(asked.from)} has ${count} listed.`
    if (asked.complete && others.length > 0) {
      const equal = others.filter((night) => aboutAsBusy(night.events.length, events.length))
      const [busier, quieter] = [1, -1].map((sign) => others.filter((night) => !equal.includes(night) && sign * (night.events.length - events.length) > 0))
      const day = weekday(asked.from)
      const stands =
        busier.length === others.length ? `the quietest of the ${day}s compared`
        : quieter.length === others.length ? `the busiest of the ${day}s compared`
        : busier.length > others.length / 2 ? "on the quiet side"
        : quieter.length > others.length / 2 ? "on the busy side"
        : `an ordinary ${day}`
      const named = (nights) => listed(nights.map((night) => `${longDay(night.day)} with ${night.events.length}`))
      const groups = [
        ...(busier.length > 0 ? [`${busier.length} busier (${named(busier)})`] : []),
        ...(equal.length > 0 ? [`${equal.length} about as busy`] : []),
        ...(quieter.length > 0 ? [`${quieter.length} quieter (${named(quieter)})`] : []),
      ]
      answer = `${longDay(asked.from)} is ${stands}, with ${count} listed. Next to it, of the ${plural(others.length, `other ${day}`)} compared: ${listed(groups)}.`
    }
    // Two nights that were both read to the end; otherwise the one that was asked about is told alone.
    const pair = options.or && nights.length === 2 ? sideBySide([asked.from, options.or].map((day) => nights.find((night) => night.day === day))) : null
    const latestFirst = (a, b) => (time(b) ?? "").localeCompare(time(a) ?? "")
    const line = (event) => `${event.title} (${event.venue.name}${event.availability === "sold_out" ? ", sold out" : ""})`
    const places = [...new Set(reading.windows.flatMap(({ events }) => events.map(({ venue }) => venue.name)))].sort((a, b) => a.localeCompare(b))
    const night = {
      heading: `On ${longDay(asked.from)}`,
      table: {
        columns: ["Time", "Event", "Place", "Kind", "Price"],
        rows: events.map((event) => [
          time(event) ?? "not stated",
          { text: event.title, href: event.url },
          event.venue.name,
          event.genres.join(", ") || event.format || "not stated",
          event.availability === "sold_out" ? "sold out" : price(event),
        ]),
      },
    }
    const elsewhere = others.some((night) => night.events.length > 0)
      ? [{
          heading: "On the other nights",
          list: others.map(({ day, events }) => ({
            text: longDay(day),
            note: events.length === 0 ? "nothing listed" : events.toSorted(latestFirst).slice(0, NAMES).map(line).join("; ") + (events.length > NAMES ? `; and ${events.length - NAMES} more` : ""),
          })),
        }]
      : []
    return {
      answer: pair?.answer ?? answer,
      sections: [
        {
          heading: options.or ? "The nights in numbers" : `${weekday(asked.from)}s compared`,
          table: {
            columns: ["Night", "Events", "Places", "Sold out", "Days from now"],
            rows: nights.map(({ day, events }) => [
              longDay(day) + (day === asked.from ? " (yours)" : ""),
              events.length,
              new Set(events.map(({ venue }) => venue.name)).size,
              events.filter(({ availability }) => availability === "sold_out").length,
              daysBetween(reading.read_on, day),
            ]),
          },
        },
        ...(pair ? [pair.section] : [night, ...elsewhere]),
        {
          heading: "Places in this report",
          text: places.length > 0 ? `${places.join(", ")}. A place you know can be missing because it had nothing listed that fits this question, because a night was not fully read, or because it is not one we can read. Check its own agenda.` : "None.",
        },
      ],
      limits: [
        "Later nights look quieter than they will be, because many events are not announced yet. Compare nights that are about as far away, and check again closer to the date.",
        "Exhibitions, festivals and other runs are found on their first day only. One that opened earlier and is still on is not in it.",
        "It does not know about holidays, school breaks or big matches elsewhere.",
        "A count does not say how big an event is, or whether it draws the same crowd as yours. Read the list.",
        ...(options.category || options.search ? ["It compares only the kind of event that was asked for. Others may compete for the same evening."] : []),
      ],
    }
  },
}
