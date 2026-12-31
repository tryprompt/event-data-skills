import { addDays, daysReadIn, decimals, eventsOf, isAt, isOn, listed, longDay, mainKind, median, money, placesIn, placesWithout, plural, price, quantile } from "./events.mjs"
import { Stop, windowsAt } from "./prompt-data.mjs"

/** Fewer prices than this say too little to call one normal. */
const ENOUGH = 5

/** Where a price stands among those of one place, from high to low. */
const STANDINGS = ["higher than all of them", "on the high side", "a normal price", "on the low side", "lower than all of them"]
function standing(yours, amounts) {
  if (yours > Math.max(...amounts)) return STANDINGS[0]
  if (yours < Math.min(...amounts)) return STANDINGS[4]
  if (yours > quantile(amounts, 0.75)) return STANDINGS[1]
  if (yours < quantile(amounts, 0.25)) return STANDINGS[3]
  return STANDINGS[2]
}

export default {
  name: "ticket-price-check",
  title: "Ticket price check",
  about: "Shows what places like yours charge for the same kind of event, names every event it compared, and says where your price sits.",
  options: {
    like: { about: "The places most like yours, with commas between them. Only their events are read and paid for", required: true, example: '"First place, Second place"' },
    price: { about: "Your price, to place among the others" },
    from: { about: "The first day (default today)", day: true },
    to: { about: "The last day (default six weeks on)", day: true },
  },
  windows({ options, today }) {
    if (options.price !== undefined && !/^\d+(\.\d{1,2})?$/.test(options.price)) {
      throw new Stop("--price takes an amount like 24 or 24.50.")
    }
    const from = options.from ?? today
    const to = options.to ?? addDays(from, 41)
    if (to < from) throw new Stop("--to is before --from.")
    return windowsAt(placesIn(options.like), { from, to })
  },
  /** Every place is judged by itself. One middle price over a club and an arena would be nobody's price. */
  build({ reading, options }) {
    const places = placesIn(options.like)
    const read = eventsOf(reading)
    const all = read.filter(isOn)
    const near = all.filter((event) => places.some((place) => isAt(event, place)))
    const kind = mainKind(near)
    const stated = kind.events.filter((event) => event.price !== null)
    const free = stated.filter((event) => event.price.amount === 0).length
    const currencies = Map.groupBy(stated.filter((event) => event.price.amount > 0), (event) => event.price.currency)
    const [currency, paid] = [...currencies].sort(([, a], [, b]) => b.length - a.length)[0] ?? ["EUR", []]
    const show = (amount) => money(Math.round(amount), currency)
    const yours = options.price === undefined ? undefined : Math.round(Number(options.price) * 10 ** decimals(currency))

    const byPlace = [...Map.groupBy(paid, ({ venue }) => venue.name)]
      .map(([name, events]) => {
        const amounts = events.map((event) => event.price.amount)
        const enough = events.length >= ENOUGH
        return { name, events, amounts, enough, middle: median(amounts), stands: enough && yours !== undefined ? standing(yours, amounts) : null }
      })
      .sort((a, b) => a.middle - b.middle)
    const known = byPlace.filter(({ enough }) => enough)
    const thin = byPlace.filter(({ enough }) => !enough)
    const range = ({ amounts }) => `${show(Math.min(...amounts))} to ${show(Math.max(...amounts))}`

    const { silent, said } = placesWithout(near, places, reading.windows, options)
    const lacks = (some) => places.filter((place) => !silent.includes(place) && !some.some((event) => isAt(event, place)))
    const otherKind = lacks(kind.events)
    const noPrice = lacks(paid).filter((place) => !otherKind.includes(place))
    const others = near.length - kind.events.length
    const verdicts = STANDINGS.flatMap((stands) => {
      const names = known.filter((place) => place.stands === stands).map(({ name }) => name)
      return names.length > 0 ? [`${stands} at ${listed(names)}`] : []
    })
    const answer = [
      known.length === 0 ? "Too few prices were found to say what is normal." : yours === undefined ? "" : `${show(yours)} is ${listed(verdicts)}.`,
      ...known.map((place) => `${place.name}: ${place.events.length} ${kind.many} from ${range(place)}, with ${show(place.middle)} in the middle.`),
      ...(thin.length > 0 ? [`Too few to judge: ${listed(thin.map(({ name, events }) => `${name} (${events.length})`))}.`] : []),
      ...(noPrice.length > 0 ? [`No price is stated at ${listed(noPrice)}.`] : []),
      ...(others > 0 ? [`Only ${kind.many} are compared, because most events here are: ${plural(others, "event")} of another kind ${others === 1 ? "is" : "are"} left out${otherKind.length > 0 ? `, also everything at ${listed(otherKind)}` : ""}. Choose a kind of event to compare another.`] : []),
      ...said,
    ].filter(Boolean).join(" ")

    const edge = ({ events }, sign) => {
      const event = events.reduce((best, other) => (sign * (other.price.amount - best.price.amount) > 0 ? other : best))
      return `${show(event.price.amount)}, ${event.title}`
    }
    const counts = [
      [others, "of another kind"],
      [kind.events.length - stated.length, "without a price"],
      [free, "free"],
      [stated.length - free - paid.length, "in another currency"],
      [all.length - near.length, "at another place, found by the same name"],
      [read.length - all.length, "cancelled"],
    ].filter(([count]) => count > 0)
    const eventRow = (event) => [
      price(event), { text: event.title, href: event.url }, event.venue.name, longDay(event.start_date),
      event.genres.join(", ") || "not stated", event.availability?.replaceAll("_", " ") ?? "not stated",
    ]
    const dearest = paid.toSorted((a, b) => b.price.amount - a.price.amount || a.start_date.localeCompare(b.start_date))
    const rows = dearest.map(eventRow)
    if (yours !== undefined) rows.splice(dearest.filter((event) => event.price.amount >= yours).length, 0, [show(yours), "Your event", "", "", "", ""])
    const lowest = paid.filter((event) => event.price.qualifier === "from").length
    return {
      answer,
      sections: [
        {
          heading: "What this is based on",
          text:
            `${daysReadIn(reading.windows)}: ${plural(paid.length, kind.one, kind.many)} with a price, at ${plural(byPlace.length, "place")}.` +
            (counts.length > 0 ? ` Left out: ${listed(counts.map(([count, words]) => `${count} ${words}`))}.` : ""),
          ...(byPlace.length > 0 && {
            table: {
              columns: ["Place", "Prices", "Lowest", "Middle", "Highest", ...(yours === undefined ? [] : [`Your ${show(yours)}`])],
              rows: byPlace.map((place) => [
                place.name, place.events.length, edge(place, -1), place.enough ? show(place.middle) : "too few", edge(place, 1),
                ...(yours === undefined ? [] : [place.stands ?? "too few"]),
              ]),
            },
          }),
        },
        ...(paid.length > 0
          ? [{ heading: "Every event compared", text: "Highest price first. Strike out the ones that are not like yours.", table: { columns: ["Price", "Event", "Place", "Day", "Genre", "Tickets"], rows } }]
          : []),
      ],
      limits: [
        "It does not know how well known an artist is, how many people a place holds, or which room is used where a place has several. Those move a price most, so read the names.",
        ...(lowest > 0 ? [`${lowest} of the ${plural(paid.length, "price")} ${lowest === 1 ? "is a \"from\" price" : "are \"from\" prices"}: the lowest ticket, so other tickets there cost more. Compare those with your own lowest ticket.`] : []),
        "Booking fees may come on top.",
        "It shows what is asked. A sold-out event shows that a price worked once, not that it works for yours.",
      ],
    }
  },
}
