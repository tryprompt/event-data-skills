import { addDays, isOn, listed, longDay, plural, price, time } from "./events.mjs"
import { Stop } from "./prompt-data.mjs"

export default {
  name: "whats-on-newsletter",
  title: "What's on newsletter",
  about: "Drafts the events section of a local newsletter: the events by day, with links and sources.",
  options: {
    from: { about: "The first day (default today)", day: true },
    to: { about: "The last day (default six days on)", day: true },
  },
  windows({ options, today }) {
    const from = options.from ?? today
    const to = options.to ?? addDays(from, 6)
    if (to < from) throw new Stop("--to is before --from.")
    return [{ from, to }]
  },
  build({ reading }) {
    const events = reading.windows.flatMap((window) => window.events).filter(isOn)
    const lastWeek = addDays(reading.read_on, -7)
    const isNew = (event) => event.first_seen_at !== null && event.first_seen_at.slice(0, 10) > lastWeek
    const isFree = (event) => event.price?.amount === 0
    const line = (event) => ({
      text: event.title,
      href: event.url,
      note: [
        event.venue.name,
        event.genres.join(" and ") || event.format?.replaceAll("_", " ") || "kind not stated",
        time(event) ?? "time not stated",
        event.availability === "sold_out" ? "sold out, look for resale" : event.price === null ? "price not stated" : price(event),
        ...(event.end_date > event.start_date ? [`until ${longDay(event.end_date)}`] : []),
        ...(isNew(event) ? ["new this week"] : []),
      ].join(", "),
    })
    const byDay = [...Map.groupBy(events, (event) => event.start_date)].sort(([a], [b]) => a.localeCompare(b))
    const count = (test, words) => {
      const { length } = events.filter(test)
      return length > 0 ? [`${length} ${words}`] : []
    }
    const good = [...count(isFree, "free"), ...count(isNew, "new in the past week")]
    const check = [
      ...count(({ availability }) => availability === "sold_out", "sold out"),
      ...count((event) => event.price === null, "without a price"),
      ...count((event) => time(event) === null, "without a start time"),
    ]
    return {
      answer:
        `${plural(events.length, "event")} on ${plural(byDay.length, "day")}${good.length > 0 ? `, ${listed(good)}` : ""}.` +
        (check.length > 0 ? ` Look at these before you send: ${listed(check)}.` : ""),
      sections: byDay.map(([day, group]) => ({
        heading: longDay(day),
        list: group.toSorted((a, b) => (time(a) ?? "99").localeCompare(time(b) ?? "99")).map(line),
      })),
      limits: [
        "It lists what was found and picks no favourites. Choosing is your job.",
        "Exhibitions, festivals and other runs are found on their first day only. One that opened earlier and is still on is not in it.",
        "\"New this week\" means new to Prompt. A source that was added this week makes older events look new.",
        "Times, prices and ticket status can change. Open the links before you send.",
        ...(events.some(({ availability }) => availability === "sold_out") ? ["It does not know whether resale tickets are on offer now, or what they cost."] : []),
      ],
    }
  },
}
