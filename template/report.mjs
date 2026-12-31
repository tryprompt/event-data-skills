// The one file that makes this skill different. Replace the counting below with your question.
import { addDays, isOn, plural, weekday, WEEKDAYS } from "./events.mjs"

export default {
  name: "{{name}}",
  title: "{{title}}",
  about: "{{about}}",
  // This skill's own flags. `day` checks the date, and `required` stops a run
  // without it and needs an `example`.
  options: {
    from: { about: "The first day", day: true },
  },
  /** The days to read. Each event read costs a credit, so ask for no more than the answer needs. */
  windows({ options, today }) {
    const from = options.from ?? today
    return [{ from, to: addDays(from, 6) }]
  },
  /** The report. `reading` is today's; `earlier` holds the readings of days before, oldest first. */
  build({ reading }) {
    const events = reading.windows.flatMap((window) => window.events).filter(isOn)
    const rows = WEEKDAYS.map((day) => [day, events.filter((event) => weekday(event.start_date) === day).length])
    const [busiest, most] = rows.reduce((best, row) => (row[1] > best[1] ? row : best))
    return {
      answer: `${busiest} is the busiest day, with ${plural(most, "event")}.`,
      sections: [{ heading: "Events by weekday", table: { columns: ["Day", "Events"], rows } }],
      limits: ["A count of events says nothing about how many people go."],
    }
  },
}
