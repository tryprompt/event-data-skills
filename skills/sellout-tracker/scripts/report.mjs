import { addDays, daysBetween, isOn, longDay, plural, price } from "./events.mjs"
import { Stop } from "./prompt-data.mjs"

const allOf = (reading) => reading.windows.flatMap((window) => window.events)

/** What changed about one event between two readings, in words; empty when nothing did. */
function changes(before, after) {
  const found = []
  if (after.status !== before.status) found.push(after.status === "scheduled" ? "back on" : after.status)
  if (after.availability !== before.availability) {
    if (after.availability === "sold_out") found.push("sold out")
    if (after.availability === "selling_fast") found.push("selling fast")
    if (after.availability === "on_sale" && before.availability === "sold_out") found.push("tickets again")
  }
  if (before.price && after.price && price(before) !== price(after)) found.push(`price ${price(before)}, now ${price(after)}`)
  if (after.start_date !== before.start_date) found.push(`moved to ${longDay(after.start_date)}`)
  return found
}

export default {
  name: "sellout-tracker",
  title: "Sell-out tracker",
  about: "Reads the same events every day and shows what sold out, changed price or was called off since the last time.",
  options: {
    from: { about: "The first day to follow", day: true, required: true, example: "2027-01-15" },
    to: { about: "The last day to follow", day: true, required: true, example: "2027-01-24" },
  },
  windows({ options: { from, to }, today }) {
    if (to < from) throw new Stop("--to is before --from.")
    if (to < today) throw new Stop("Those days have passed.")
    return [{ from: from < today ? today : from, to }]
  },
  build({ reading, earlier }) {
    const readings = [...earlier, reading]
    const seen = new Map()
    const log = []
    for (const { read_on, windows } of readings) {
      for (const event of allOf({ windows })) {
        const before = seen.get(event.id)
        // What a source stops stating is unknown, not changed: the last known value stays.
        const known = { ...event, availability: event.availability ?? before?.availability ?? null, price: event.price ?? before?.price ?? null }
        if (before) for (const what of changes(before, known)) log.push({ read_on, event, what })
        seen.set(event.id, known)
      }
    }
    const row = ({ event, what }) => [{ text: event.title, href: event.url }, event.venue.name, longDay(event.start_date), what]
    const fresh = log.filter(({ read_on }) => read_on === reading.read_on)
    const older = log.filter(({ read_on }) => read_on !== reading.read_on).reverse()
    const on = allOf(reading).filter(isOn)
    const soldOut = on.filter(({ availability }) => availability === "sold_out")
    const stated = on.filter(({ availability }) => availability !== null)
    const now = `${soldOut.length} of the ${plural(stated.length, "event")} that ${stated.length === 1 ? "says" : "say"} how tickets are going ${soldOut.length === 1 ? "is" : "are"} sold out.`
    return {
      answer: earlier.length > 0
        ? `${plural(fresh.length, "change")} noticed on ${longDay(reading.read_on)}. ${now}`
        : `${now} This is the first reading, so it cannot say yet what changed. Run it again tomorrow with the same days.`,
      sections: [
        ...(fresh.length > 0
          ? [{ heading: `Noticed on ${longDay(reading.read_on)}`, table: { columns: ["Event", "Place", "Date", "What changed"], rows: fresh.map(row) } }]
          : []),
        ...(older.length > 0
          ? [{ heading: "Before that", table: { columns: ["Noticed", "Event", "Place", "Date", "What changed"], rows: older.map((change) => [longDay(change.read_on), ...row(change)]) } }]
          : []),
        {
          heading: "Sold out now",
          text: soldOut.length === 0 ? "Nothing is stated to be sold out." : undefined,
          list: soldOut.map((event) => ({
            text: event.title,
            href: event.url,
            note: `${event.venue.name}, ${longDay(event.start_date)}, ${plural(daysBetween(reading.read_on, event.start_date), "day")} ahead`,
          })),
        },
      ],
      limits: [
        `${on.length - stated.length} of the ${plural(on.length, "event")} do not say how tickets are going.`,
        "A change is dated by the reading that noticed it. It happened some time after that event was last read.",
        "An event that disappears from the listings, or moves outside these days, is not reported.",
        "Sold out is what the source says. Tickets can still turn up in resale, which this does not follow.",
      ],
    }
  },
}
