// Made-up events in the exact shape the API returns, for the samples and the tests. Nothing here
// is a real place, artist or price, so a sample can be published by anyone. Seeded: the same
// events every time.

import { addDays, weekday, WEEKDAYS } from "../shared/scripts/events.mjs"

const VENUES = [
  ["The Lantern Room", "club_nights"], ["Dock Nine", "club_nights"], ["Basement Fern", "club_nights"],
  ["Warehouse Plum", "club_nights"], ["Club Tangent", "club_nights"], ["The Boiler Yard", "club_nights"],
  ["Tin Roof Hall", "pop_rock"], ["The Quiet Engine", "pop_rock"], ["Heron Stage", "pop_rock"],
  ["Marble Hall", "classical_opera"], ["The Side Door", "comedy"], ["Little Orbit Theatre", "stage"],
]
const KINDS = {
  club_nights: { subject: "music", format: "club night", genres: ["house", "techno", "disco"], hour: 23, prices: [1200, 1500, 1750, 2000], parents: ["music"] },
  pop_rock: { subject: "music", format: "concert", genres: ["indie", "rock", "pop"], hour: 20, prices: [1450, 1800, 2200, 2750, 3200], parents: ["music"] },
  classical_opera: { subject: "music", format: "concert", genres: ["classical"], hour: 20, prices: [2400, 2900, 3900, 0], parents: ["music"] },
  comedy: { subject: "comedy", format: "performance", genres: ["stand-up"], hour: 20, prices: [1200, 1500, 1600], parents: [] },
  stage: { subject: "theatre", format: "performance", genres: ["theatre"], hour: 19, prices: [1700, 2000, 2250], parents: [] },
}
const FIRST = "Velvet Paper Copper Slow Northern Electric Hollow Golden Second Distant Plastic Midnight".split(" ")
const LAST = "Weather Harbour Pigeons Signal Orchard Machine Letters Tides Parade Static Garden Mirrors".split(" ")
/** How likely a venue has something on, Monday to Sunday. */
const NIGHTS = {
  club_nights: [0, 0.05, 0.1, 0.3, 0.6, 0.75, 0.15],
  other: [0.25, 0.4, 0.55, 0.6, 0.7, 0.75, 0.5],
}

/** Mulberry32, a small seeded random number generator. */
function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Every made-up event from `start`, for `days` days, as it stood on `readOn`. Another seed is another city. */
function events(start, days, readOn, seed = 7) {
  const next = random(seed)
  const pick = (list) => list[Math.floor(next() * list.length)]
  const id = (kind, number) => `00000000-0000-4000-8000-${kind}${String(number).padStart(11, "0")}`
  const made = []
  for (let offset = 0; offset < days; offset++) {
    const day = addDays(start, offset)
    for (const [at, [venue, category]] of VENUES.entries()) {
      if (next() > (NIGHTS[category] ?? NIGHTS.other)[WEEKDAYS.indexOf(weekday(day))]) continue
      const kind = KINDS[category]
      const amount = pick(kind.prices)
      const priced = next() > 0.15
      const lead = Math.round((category === "club_nights" ? 14 : 35) + next() * 45)
      const slug = `${pick(FIRST)} ${pick(LAST)}`
      const seen = addDays(day, -lead)
      made.push({
        id: id(1, made.length + 1), title: slug, market: "sample", start_date: day,
        start_at: next() > 0.08 ? `${day}T${kind.hour}:00:00+01:00` : null,
        end_date: null, status: next() > 0.03 ? "scheduled" : "cancelled",
        availability: pick(["on_sale", "on_sale", "on_sale", "on_sale", "selling_fast", "sold_out", null]),
        price: priced ? { amount, currency: "EUR", qualifier: amount === 0 || next() > 0.5 ? "exact" : "from" } : null,
        subject: kind.subject, format: kind.format, genres: [pick(kind.genres)],
        categories: [...kind.parents, category], venue: { id: id(2, at + 1), name: venue },
        url: `https://example.com/${slug.toLowerCase().replace(" ", "-")}`,
        source: { name: venue, url: "https://example.com/agenda", attribution: null },
        first_seen_at: `${seen}T09:00:00Z`, last_changed_at: `${seen}T09:00:00Z`,
        extras: [],
      })
    }
  }
  return made.filter((event) => event.first_seen_at.slice(0, 10) <= readOn)
}

const inWindow = (all, from, to) => ({
  from, to, next: null, complete: true, events: all.filter((event) => event.start_date >= from && event.start_date <= to),
})
const under = (category) => (event) => event.categories.includes(category)

/** Places of about one size, each read on its own. */
const PLACES = ["Tin Roof Hall", "The Quiet Engine", "Heron Stage"]
const atPlaces = (all, places, from, to) =>
  places.map((place) => ({ ...inWindow(all.filter(({ venue }) => venue.name === place), from, to), place }))

/** Made-up cities around one another, and club nights there with the names that play. */
const CITIES = [["Sample City", 0, 7], ["Millford", 42, 21], ["Northbridge", 96, 33], ["Eastmere", 178, 45]]
const NIGHTS_OUT = ["Late Shift", "Open Till Six", "Low Ceiling", "Second Room"]
function clubNights([place, km, seed], from, days) {
  const next = random(seed)
  const name = () => `${FIRST[Math.floor(next() * FIRST.length)]} ${LAST[Math.floor(next() * 5)]}`
  const all = events(from, days, "2027-01-04", seed).filter(under("club_nights")).map((event, at) => {
    const title = NIGHTS_OUT[at % NIGHTS_OUT.length]
    const lineup = [name(), name()].map((name) => ({ name, day: null, starts_at: null, room: null, cancelled: false }))
    return {
      ...event, id: `00000000-0000-4000-8000-${seed}${String(at + 1).padStart(10, "0")}`, title,
      url: `https://example.com/${title.toLowerCase().replaceAll(" ", "-")}`, extras: ["lineup"], lineup,
    }
  })
  return { ...inWindow(all, from, addDays(from, days - 1)), market: "sample", place, km }
}

/** The samples of the skills that need more than one week of everything. */
const RECIPES = {
  "date-clash-checker": () => {
    const all = events("2027-01-04", 49, "2027-01-04").filter(under("club_nights"))
    const days = ["2027-01-23", "2027-01-16", "2027-01-30", "2027-01-09", "2027-02-06"]
    return {
      options: { date: "2027-01-23", category: "club_nights" },
      readings: [{ read_on: "2027-01-04", windows: days.map((day) => inWindow(all, day, day)) }],
    }
  },
  "artist-nearby": () => ({
    options: { date: "2027-01-23", days: "3", within: "250", category: "club_nights", "line-ups": true },
    readings: [{ read_on: "2027-01-04", windows: CITIES.map((city) => clubNights(city, "2027-01-20", 7)) }],
  }),
  "ticket-price-check": () => ({
    options: { like: PLACES.join(", "), from: "2027-01-04", to: "2027-01-31", category: "music", price: "24" },
    readings: [{ read_on: "2027-01-04", windows: atPlaces(events("2027-01-04", 28, "2027-01-04"), PLACES, "2027-01-04", "2027-01-31") }],
  }),
  "evening-planner": () => ({
    options: { near: "Marble Hall, Little Orbit Theatre", from: "2027-01-04", to: "2027-01-17" },
    readings: [{ read_on: "2027-01-04", windows: atPlaces(events("2027-01-04", 14, "2027-01-04"), ["Marble Hall", "Little Orbit Theatre"], "2027-01-04", "2027-01-17") }],
  }),
  "announcement-timing": () => ({
    options: { date: "2027-03-13" },
    readings: [{ read_on: "2027-01-04", windows: [inWindow(events("2027-01-04", 14, "2027-01-04"), "2027-01-04", "2027-01-17")] }],
  }),
  "sellout-tracker": () => {
    const [from, to] = ["2027-01-15", "2027-01-24"]
    const start = inWindow(events(from, 10, "2027-01-04"), from, to)
    const open = start.events.filter((event) => event.status === "scheduled" && event.availability === "on_sale")
    const change = (window, changes) => {
      const later = structuredClone(window)
      for (const [event, values] of changes) Object.assign(later.events.find(({ id }) => id === event.id), values)
      return later
    }
    const priced = open.slice(4).find((event) => event.price !== null)
    const second = change(start, [[open[0], { availability: "selling_fast" }], [open[1], { availability: "sold_out" }]])
    const third = change(second, [
      [open[0], { availability: "sold_out" }], [open[2], { availability: "selling_fast" }],
      [open[3], { status: "cancelled" }],
      [priced, { price: { ...priced.price, amount: priced.price.amount + 300 } }],
    ])
    return {
      options: { from, to },
      readings: [["2027-01-04", start], ["2027-01-05", second], ["2027-01-06", third]].map(([read_on, window]) => ({ read_on, windows: [window] })),
    }
  },
}
const week = () => ({
  options: { from: "2027-01-04" },
  readings: [{ read_on: "2027-01-04", windows: [inWindow(events("2027-01-04", 7, "2027-01-04"), "2027-01-04", "2027-01-10")] }],
})

export const sampleFor = (name) => `${JSON.stringify((RECIPES[name] ?? week)(), null, 1)}\n`
