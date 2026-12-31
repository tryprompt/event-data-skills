// Writes a report as Markdown (to paste) and as one HTML file (to open, print or send).
//
// A report is { title, scope, answer, notice?, sections: [{ heading, text?, table?, list? }], limits: [] }.
// A table is { columns, rows }. A cell or list item is text, a number, or { text, href }; a list
// item may add `note`. Event text comes from other people's websites, so all of it is escaped.

const webAddress = (href) => {
  try {
    const url = new URL(href)
    return ["https:", "http:"].includes(url.protocol) ? url.href : null
  } catch {
    return null
  }
}
const parts = (cell) => (cell !== null && typeof cell === "object" ? cell : { text: cell })

const md = (text) => String(text ?? "").replace(/\s+/g, " ").replace(/[\\`*_[\]<>|]/g, "\\$&")
const mdCell = (cell) => {
  const { text, href, note } = parts(cell)
  const url = webAddress(href)?.replace(/[()|]/g, (sign) => `%${sign.charCodeAt(0).toString(16)}`)
  return (url ? `[${md(text)}](${url})` : md(text)) + (note ? `, ${md(note)}` : "")
}

export function toMarkdown(report) {
  const lines = [`# ${md(report.title)}`, "", md(report.scope), ""]
  // First, so nobody takes half an answer for a whole one.
  if (report.notice) lines.push(`**${md(report.notice)}**`, "")
  lines.push(md(report.answer), "")
  for (const { heading, text, table, list } of report.sections) {
    lines.push(`## ${md(heading)}`, "")
    if (text) lines.push(md(text), "")
    if (table) {
      const row = (cells) => `| ${cells.map(mdCell).join(" | ")} |`
      const align = table.columns.map((_, at) => (typeof table.rows[0]?.[at] === "number" ? "---:" : "---"))
      lines.push(row(table.columns), `| ${align.join(" | ")} |`, ...table.rows.map(row), "")
    }
    if (list) lines.push(...list.map((item) => `- ${mdCell(item)}`), "")
  }
  lines.push("## What this does not tell you", "", ...report.limits.map((limit) => `- ${md(limit)}`), "")
  return lines.concat(md(report.footer), "").join("\n")
}

const SIGNS = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }
const html = (text) => String(text ?? "").replace(/[&<>"']/g, (sign) => SIGNS[sign])
const htmlCell = (cell) => {
  const { text, href, note } = parts(cell)
  const url = webAddress(href)
  return (url ? `<a href="${html(url)}">${html(text)}</a>` : html(text)) + (note ? `, ${html(note)}` : "")
}

const STYLE = `:root{color-scheme:light dark;--line:light-dark(#ddd,#444);--quiet:light-dark(#5c5c5c,#aaa)}
body{font:16px/1.55 system-ui,sans-serif;max-width:46rem;margin:3rem auto;padding:0 1.25rem}
h1{font-size:1.8rem;line-height:1.2}h2{font-size:1.15rem;margin-top:2.25rem}
.answer{font-size:1.2rem}.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%}
th,td{text-align:left;padding:.45rem .75rem .45rem 0;border-bottom:1px solid var(--line);vertical-align:top}
.n{text-align:right;font-variant-numeric:tabular-nums}footer,.limits,.scope{color:var(--quiet);font-size:.9rem}`

export function toHtml(report) {
  const number = (cell) => (typeof cell === "number" ? ' class="n"' : "")
  const section = ({ heading, text, table, list }) =>
    `<h2>${html(heading)}</h2>` +
    (text ? `<p>${html(text)}</p>` : "") +
    (table
      ? `<div class="scroll"><table><thead><tr>${table.columns
          .map((name, at) => `<th scope="col"${number(table.rows[0]?.[at])}>${html(name)}</th>`)
          .join("")}</tr></thead><tbody>${table.rows
          .map((row) => `<tr>${row.map((cell) => `<td${number(cell)}>${htmlCell(cell)}</td>`).join("")}</tr>`)
          .join("\n")}</tbody></table></div>`
      : "") +
    (list ? `<ul>${list.map((item) => `<li>${htmlCell(item)}</li>`).join("\n")}</ul>` : "")
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>${html(report.title)}</title><style>${STYLE}</style></head><body><main>
<h1>${html(report.title)}</h1><p class="scope">${html(report.scope)}</p>${report.notice ? `<p><strong>${html(report.notice)}</strong></p>` : ""}<p class="answer">${html(report.answer)}</p>
${report.sections.map(section).join("\n")}
<section class="limits"><h2>What this does not tell you</h2><ul>${report.limits
    .map((limit) => `<li>${html(limit)}</li>`)
    .join("")}</ul></section>
</main><footer>${html(report.footer)}</footer></body></html>
`
}
