// The events a report was made from, as a file for a spreadsheet: what was paid for is the person's
// to keep. One row for each event, and the columns are called as in Prompt Data's own export. Extras
// that these reports do not buy have no column.

const COLUMNS = [
  "id", "title", "market", "start_date", "start_at", "end_date", "date_rule", "status", "availability",
  "price.amount", "price.currency", "price.qualifier", "subject", "format", "genres", "categories",
  "venue.id", "venue.name", "url", "source.name", "source.url", "source.attribution", "first_seen_at", "last_changed_at",
]

/** Where a spreadsheet could take a formula to start, also when it splits on semicolons
 * (https://owasp.org/www-community/attacks/CSV_Injection). A title is text from someone else's website. */
const STARTS_A_FORMULA = /(^|[;\t\r\n]["' ]*)(?=[=+\-@\t\r])/g

function cell(value) {
  const text = !Array.isArray(value) ? String(value ?? "") : typeof value[0] === "object" ? JSON.stringify(value) : value.join("|")
  const safe = text.replace(STARTS_A_FORMULA, "$1'")
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}

/** Every event once. The mark in front is how Excel learns that the text is UTF-8. */
export function toCsv(events) {
  const columns = [...COLUMNS, ...(events.some(({ lineup }) => lineup) ? ["lineup"] : [])]
  const once = [...new Map(events.map((event) => [event.id, event])).values()]
  const rows = once.map((event) => columns.map((column) => cell(column.split(".").reduce((value, key) => value?.[key], event))))
  return `\uFEFF${[columns.map((column) => column.replace(".", "_")), ...rows].map((row) => `${row.join(",")}\r\n`).join("")}`
}
