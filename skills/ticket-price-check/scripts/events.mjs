// Small helpers for reports: days, prices, medians. Dates are plain YYYY-MM-DD text.

const DAY_MS = 86_400_000
export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
const MONTHS = "January February March April May June July August September October November December".split(" ")

const utc = (day) => new Date(`${day}T00:00:00Z`)
export const isDay = (text) =>
  /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(utc(text).getTime()) && utc(text).toISOString().startsWith(text)
export const addDays = (day, count) => new Date(utc(day).getTime() + count * DAY_MS).toISOString().slice(0, 10)
export const daysBetween = (from, to) => Math.round((utc(to) - utc(from)) / DAY_MS)
export const weekday = (day) => WEEKDAYS[(utc(day).getUTCDay() + 6) % 7]
export const longDay = (day) => `${weekday(day)} ${utc(day).getUTCDate()} ${MONTHS[utc(day).getUTCMonth()]}`

/** The days a window was read over. One that stopped early never reached its last day. */
export const daysRead = ({ from, to, through = to }) =>
  through === null ? "The part that was read" : `${longDay(from)} to ${longDay(through)}`

/** The days that several windows were all read over. */
export const daysReadIn = (windows) => {
  const [first, ...others] = windows.map(daysRead)
  return others.every((days) => days === first) ? first : "The part that was read"
}

/** The local start time as the source gave it, or null when it gave a day and no hour. */
export const time = (event) => event.start_at?.slice(11, 16) ?? null
/** Still going ahead: not cancelled and not postponed. */
export const isOn = (event) => event.status === "scheduled"

/** How many decimals a currency's smallest unit is: 2 for the euro, 0 for the yen. */
export const decimals = (currency) =>
  new Intl.NumberFormat("en-GB", { style: "currency", currency }).resolvedOptions().maximumFractionDigits
/** An amount in the currency's smallest unit, as the API gives it. */
export function money(amount, currency) {
  const unit = 10 ** decimals(currency)
  const digits = amount % unit === 0 ? 0 : decimals(currency)
  return new Intl.NumberFormat("en-GB", {
    style: "currency", currency, minimumFractionDigits: digits, maximumFractionDigits: digits,
  }).format(amount / unit)
}
export function price({ price }) {
  if (price === null) return "not stated"
  if (price.amount === 0) return "free"
  return (price.qualifier === "from" ? "from " : "") + money(price.amount, price.currency)
}

/** The value a share of the way through the sorted numbers; 0.5 is the median. */
export function quantile(numbers, share) {
  const sorted = [...numbers].sort((a, b) => a - b)
  const at = (sorted.length - 1) * share
  const low = Math.floor(at)
  return sorted[low] + ((sorted[low + 1] ?? sorted[low]) - sorted[low]) * (at - low)
}
export const median = (numbers) => quantile(numbers, 0.5)
export const plural = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`
/** "a, b and c". */
export const listed = (items) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`)

/** One name, however it is typed, as its words: "Björk" and "BJORK" are the same. */
export const plain = (name) => name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().match(/[\p{L}\p{N}]+/gu)?.join(" ") ?? name
/** The places in an option like "Paradiso, Bitterzoet". */
export const placesIn = (text) => [...new Set((text ?? "").split(",").map((name) => name.trim()).filter(Boolean))]
/** Whether an event is at a place of this name. A search also finds the name in a title elsewhere. */
export const isAt = (event, place) => ` ${plain(event.venue.name)} `.includes(` ${plain(place)} `)

/** Whether only one kind of event was read, or only events with certain words: the rest is then not known. */
export const isNarrowed = ({ category, search }) => Boolean(category || search)

/**
 * The places with none of these events, and why: `unread` where the reading never got there or stopped
 * too soon to say, `missing` where nothing goes by that name. `said` tells the reader.
 */
export function placesWithout(events, places, windows, options) {
  const silent = places.filter((place) => !events.some((event) => isAt(event, place)))
  const isUnread = ({ complete, through }) => complete === false && !through
  const unread = silent.filter((place) => isUnread(windows.find((window) => window.place === place) ?? windows[0]))
  const missing = silent.filter((place) => !unread.includes(place))
  const said = [
    ...(unread.length > 0 ? [`Not read: ${listed(unread)}.`] : []),
    ...(missing.length > 0 ? [`Nothing was found at ${listed(missing)}: check how its own website writes the name${isNarrowed(options) ? ", or ask for every kind of event" : ""}.`] : []),
  ]
  return { silent, said }
}

/** The events of the kind most of them are, and what to call them: a concert is not compared with a
 * club night. An event that states no kind says nothing, so it is only counted when none does. */
export function mainKind(events) {
  const stated = events.filter(({ format }) => format !== null)
  const [[format, alike] = [null, events]] = [...Map.groupBy(stated, (event) => event.format)].sort(([, a], [, b]) => b.length - a.length)
  if (format === null) return { events: alike, one: "event", many: "events" }
  const one = format.replaceAll("_", " ")
  return { events: alike, one, many: /(s|sh|ch)$/.test(one) ? `${one}es` : one.replace(/([^aeiou])y$/, "$1ie") + "s" }
}
/** Every event read once, also when two windows found it. */
export const eventsOf = ({ windows }) => [...new Map(windows.flatMap(({ events }) => events).map((event) => [event.id, event])).values()]
