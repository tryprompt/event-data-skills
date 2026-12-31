import { addDays, daysBetween, daysRead, isOn, longDay, mainKind, median, plural, quantile } from "./events.mjs"

/** Fewer events than this say too little. */
const ENOUGH = 5
const leadOf = (event) => daysBetween(event.first_seen_at.slice(0, 10), event.start_date)

export default {
  name: "announcement-timing",
  title: "Announcement timing",
  about: "Shows how far ahead similar events are listed, and when a quarter and half of them would be listed for your date.",
  options: {
    date: { about: "The date of your event, to count back from", day: true },
  },
  /**
   * The next two weeks, whatever date is asked about: the closer the day, the fewer late announcements are still missing.
   * Reading further ahead would hold only the early announcers and make the lead look longer.
   */
  windows: ({ today }) => [{ from: today, to: addDays(today, 13) }],
  build({ reading, options }) {
    const on = reading.windows.flatMap((window) => window.events).filter(isOn)
    const events = on.filter((event) => event.first_seen_at !== null)
    const kinds = [...Map.groupBy(events, (event) => event.format ?? "not stated")].sort(([, a], [, b]) => b.length - a.length)
    const kind = mainKind(events)
    const leads = kind.events.map(leadOf)
    const enough = leads.length >= ENOUGH
    const early = enough ? Math.round(quantile(leads, 0.75)) : null
    const middle = enough ? Math.round(median(leads)) : null
    const days = (count) => plural(count, "day")
    let answer = `Too few ${kind.many} were found to say.`
    if (enough) {
      const basis = `Of the ${leads.length} ${kind.many} from ${daysRead(reading.windows[0])}, half were listed at least ${days(middle)} ahead and a quarter at least ${days(early)} ahead.${kinds.length > 1 ? " Other kinds of event differ: see the table." : ""}`
      answer = basis
      if (options.date) {
        const by = (lead) => {
          const day = addDays(options.date, -lead)
          return longDay(day) + (day < reading.read_on ? " (already passed)" : "")
        }
        answer = `For ${longDay(options.date)}, list yours by ${by(middle)} to be as early as half of the ${kind.many}, or by ${by(early)} to be among the earliest quarter. ${basis}`
      }
    }
    return {
      answer,
      sections: [
        {
          heading: "Days ahead, by kind of event",
          text: `${daysRead(reading.windows[0])}: ${plural(events.length, "event")} counted.`,
          table: {
            columns: ["Kind", "Events", "Half listed by", "A quarter listed by"],
            rows: kinds.map(([kind, group]) =>
              group.length < ENOUGH
                ? [kind, group.length, "too few", "too few"]
                : [kind, group.length, ...[0.5, 0.75].map((share) => days(Math.round(quantile(group.map(leadOf), share))))],
            ),
          },
        },
        {
          heading: "Listed earliest",
          list: events
            .toSorted((a, b) => leadOf(b) - leadOf(a))
            .slice(0, 5)
            .map((event) => ({ text: event.title, href: event.url, note: `${event.venue.name}, ${days(leadOf(event))} ahead` })),
        },
      ],
      limits: [
        "The days count from when Prompt first held the listing, give or take a day. The event may have been public before that, above all where the source was added recently.",
        "Events that are not listed yet are missing. They are the late ones, so the real middle can be fewer days ahead.",
        ...(on.length > events.length ? [`${plural(on.length - events.length, "event")} without a first day could not be counted.`] : []),
        "Listed is not the same as announced: a post on social media may have come first.",
        "It shows what others do, not what sells best.",
      ],
    }
  },
}
