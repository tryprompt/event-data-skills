// Reads events from the Prompt Data API: one credit for each event, and an event that was paid for
// is free to read again for 30 days.
//
// The key comes from PROMPT_API_KEY or a .env file, goes only to the API's address, and is never printed.

const API = "https://api.tryprompt.app"
const CONSOLE = "https://data.tryprompt.app"
export const BILLING = `${CONSOLE}/#/billing`
const THIS_MACHINE = ["127.0.0.1", "localhost", "[::1]"]
const PAGE = 100
/** What an extra adds to the credit an event costs, for an event that holds it. */
export const EXTRAS = { lineup: 2, visit: 1, history: 2 }
const TIMEOUT_MS = 30_000

/** Something the person can fix. Its message is all they need to read. */
export class Stop extends Error {
  /** The balance, when it is the reason: what was read before it can still be used. */
  balance = undefined
}

function address(env) {
  let url
  try {
    url = new URL(env.PROMPT_API_URL || API)
  } catch {
    throw new Stop("PROMPT_API_URL is not an address. Leave it unset to use Prompt Data.")
  }
  const safe = url.protocol === "https:" || (url.protocol === "http:" && THIS_MACHINE.includes(url.hostname))
  if (!safe || url.username || url.password || url.pathname !== "/") {
    throw new Stop("PROMPT_API_URL must be an https address without a user name, password or path.")
  }
  return url
}

function keyFrom(env) {
  const key = (env.PROMPT_API_KEY ?? "").trim()
  if (!key) {
    throw new Stop(
      `No key was found. Make one at ${CONSOLE}, and save it in a file named .env in this folder, as this line:\n` +
        "PROMPT_API_KEY=<your key>\nTo see an example without a key, add --sample.",
    )
  }
  if (!/^[\x21-\x7e]+$/.test(key)) throw new Stop("PROMPT_API_KEY holds a character no key has. Copy it again.")
  return key
}

/** What a refusal means for the person, by its status. */
function refusal(status, problem) {
  if (status === 401) return `The API refused PROMPT_API_KEY. Check it, or make a new key at ${CONSOLE}.`
  if (status === 402) {
    return `No credits left for the next event. Buy credits at ${BILLING} and run this again. What you paid for in the last 30 days can still be read.`
  }
  if (Array.isArray(problem.errors)) {
    return `The API refused this question. --help lists what you can ask.\n${problem.errors.map(({ parameter, detail }) => `${parameter}: ${detail}`).join("\n")}`
  }
  return `The API answered ${status}: ${problem.detail ?? problem.title ?? "no reason given"}`
}

async function ask(path, question, { env, fetch, agent }) {
  const url = new URL(path, address(env))
  for (const [name, value] of Object.entries(question)) {
    if (value !== undefined && value !== null) url.searchParams.set(name, String(value))
  }
  const headers = { authorization: `Bearer ${keyFrom(env)}`, accept: "application/json", "user-agent": agent }
  let response
  let body
  try {
    response = await fetch(url, { headers, redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS) })
    body = await response.text()
  } catch {
    // The error itself can quote the request, key and all, so it is not repeated here.
    throw new Stop(`No complete answer from ${url.host}. Run this again: what you have paid for is free to read again for 30 days.`)
  }
  let answer = {}
  try {
    answer = JSON.parse(body)
  } catch {
    if (response.ok) throw new Stop(`${url.host} did not answer with JSON.`)
  }
  if (!response.ok) {
    throw Object.assign(new Stop(refusal(response.status, answer ?? {})), { balance: response.status === 402 ? (answer?.balance ?? 0) : undefined })
  }
  return { answer, headers: response.headers }
}

/** What the balance is after an answer, or null when it does not say. */
const balanceIn = (headers) => {
  const remaining = headers.get("prompt-credits-remaining")
  return remaining === null ? null : Number(remaining)
}

/** Every city, with its key, name, country, timezone and number of events to come, and the balance. Free. */
export async function readCities(io) {
  const { answer, headers } = await ask("/v1/markets", {}, io)
  return { cities: answer.data, remaining: balanceIn(headers) }
}

/**
 * One page of events. `question` holds the API's own parameters.
 * @returns {Promise<{events: object[], next: string | null, charged: number, remaining: number | null}>}
 */
async function readPage(question, io) {
  const { answer, headers } = await ask("/v1/events", question, io)
  return {
    events: answer.data,
    next: answer.meta.next_cursor,
    charged: answer.meta.credits,
    remaining: balanceIn(headers),
  }
}

/** The most one event can cost, with the extras asked for. */
export const mostPerEvent = (include = []) => include.reduce((sum, extra) => sum + EXTRAS[extra], 1)

/** The most places one question reads: more is a city, not a comparison. */
const MOST_PLACES = 8
/** A window for each place, so nothing else in the city is paid for. */
export function windowsAt(places, days) {
  if (places.length === 0) throw new Stop("Name at least one place.")
  if (places.length > MOST_PLACES) throw new Stop(`Name at most ${MOST_PLACES} places.`)
  return places.map((place) => ({ ...days, q: place, place }))
}

/**
 * Reads windows of days in order, into the windows, until they are complete or `budget` credits
 * are spent. A page never asks for more events than there are credits left to spend on it, with
 * every extra in `question.include`. A failure after something was paid for is told as `failure`, not thrown.
 * A window may name a market and words of its own, on top of the question's.
 */
export async function readWindows(windows, question, budget, io) {
  const most = mostPerEvent(question.include)
  let charged = 0
  let remaining = null
  for (const window of windows) {
    while (!window.complete && budget - charged >= most) {
      const limit = Math.min(PAGE, Math.floor((budget - charged) / most))
      let page
      try {
        page = await readPage({ ...question, market: window.market ?? question.market, q: [question.q, window.q].filter(Boolean).join(" ") || undefined, from: window.from, to: window.to, limit, cursor: window.next }, io)
      } catch (error) {
        // What was paid for still makes a report, which says why it is not complete.
        if (windows.every(({ events }) => events.length === 0)) throw error
        if (error.balance !== undefined) return { charged, remaining: error.balance }
        if (!(error instanceof Stop)) throw error
        return { charged, remaining, failure: error.message }
      }
      window.events.push(...page.events)
      window.next = page.next
      window.complete = page.next === null
      charged += page.charged
      remaining = page.remaining
      if (page.events.length === 0) break
    }
  }
  return { charged, remaining }
}
