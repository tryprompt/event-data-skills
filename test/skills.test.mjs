// What every skill promises, whatever its report is about.
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, test } from "node:test"
import { fileURLToPath } from "node:url"
import { commonParts } from "../tools/common.mjs"

const root = fileURLToPath(new URL("..", import.meta.url))
const NOW = new Date("2027-01-04T12:00:00Z")
const CITIES = [
  { key: "amsterdam", name: "Amsterdam", country: "NL", timezone: "Europe/Amsterdam", events: 900 },
  { key: "denhaag", name: "The Hague", country: "NL", timezone: "Europe/Amsterdam", events: 300 },
  { key: "tokyo", name: "Tokyo", country: "JP", timezone: "Asia/Tokyo", events: 50 },
  { key: "lisbon", name: "Lisbon", country: "PT", timezone: "Europe/Lisbon", events: 0 },
]
const KEY = "a-test-key"
const TEMPLATE = readFileSync(join(root, "template/SKILL.md.template"), "utf8")

for (const name of readdirSync(join(root, "skills"))) {
  describe(name, async () => {
  const skill = join(root, "skills", name)
  const { default: report } = await import(join(skill, "scripts/report.mjs"))
  const { run } = await import(join(skill, "scripts/run.mjs"))
  const { toHtml, toMarkdown } = await import(join(skill, "scripts/render.mjs"))
  const samplePath = join(skill, "assets/sample.json")
  const sample = JSON.parse(readFileSync(samplePath, "utf8"))
  const EVENT = sample.readings.at(-1).windows.find((window) => window.events.length > 0).events[0]

  /** An API that holds `perWindow` events for each window. A new one costs a credit; one that was paid for is free. */
  function fakeApi({ perWindow = 3, balance = 1000 } = {}) {
    const asked = []
    const paid = new Set()
    const fetch = async (url, init) => {
      if (url.pathname === "/v1/markets") return Response.json({ data: CITIES, meta: { credits: 0 } }, { headers: { "prompt-credits-remaining": String(balance) } })
      asked.push({ url, init })
      const offset = Number(url.searchParams.get("cursor") ?? 0)
      const day = url.searchParams.get("from")
      const data = []
      let credits = 0
      while (data.length < Math.min(Number(url.searchParams.get("limit")), perWindow - offset)) {
        const id = `${day}-${offset + data.length}`
        if (!paid.has(id) && credits === balance) break
        if (!paid.has(id)) credits += 1
        paid.add(id)
        data.push({ ...EVENT, id, start_date: day, start_at: `${day}T20:00:00+01:00` })
      }
      const count = data.length
      if (count === 0 && offset < perWindow) return Response.json({ title: "Not enough credits", balance }, { status: 402 })
      balance -= credits
      const next = offset + count < perWindow ? String(offset + count) : null
      return Response.json(
        { data, meta: { count, credits, next_cursor: next } },
        { headers: { "prompt-credits-remaining": String(balance) } },
      )
    }
    return { asked, fetch }
  }
  const required = Object.entries(report.options).flatMap(([flag, { required, example }]) =>
    required ? [`--${flag}`, example] : [],
  )
  async function go(argv, { fetch, cwd = mkdtempSync(join(tmpdir(), "skill-")), env = { PROMPT_API_KEY: KEY }, now = NOW } = {}) {
    let printed = ""
    const out = (text) => (printed += text)
    await run({ report, argv: [...(argv.includes("--city") ? [] : ["--city", "amsterdam"]), ...required, ...argv], env, cwd, fetch, now, out, sample: samplePath })
    return { printed, cwd }
  }

  test("the sample needs no key and no network, and the example in the repo is what it writes", async () => {
    const { cwd } = await go(["--sample"], { env: {}, fetch: () => assert.fail("asked the network") })
    for (const kind of ["md", "html"]) {
      assert.equal(
        readFileSync(join(cwd, "prompt-reports", name, `sample.${kind}`), "utf8"),
        readFileSync(join(root, "examples", `${name}.${kind}`), "utf8"),
        "run `npm run sync` and commit the result",
      )
    }
  })

  /** The report files a folder holds, without the readings. */
  const saved = (cwd) => readdirSync(join(cwd, "prompt-reports", name)).filter((file) => file !== "readings")

  test("a city goes by its name, is never assumed, and is checked before anything is paid", async () => {
    const api = fakeApi()
    const { printed } = await go(["--city", "the hague"], api)
    assert.match(printed, /^The Hague, Netherlands\\?\. Every kind of event/m)
    assert.ok(api.asked.every(({ url }) => url.searchParams.get("market") === "denhaag"))
    const empty = { fetch: async () => Response.json({ data: [], meta: { credits: 0 } }) }
    await assert.rejects(go([], empty), /no events to give out in any city yet/)
    assert.match((await go(["--cities"], empty)).printed, /in any city yet/)
    const refused = fakeApi()
    await assert.rejects(go(["--city", "Eindhoven"], refused), /not one of the cities[^]*The Hague \(300\)[^]*No events yet: Lisbon/)
    await assert.rejects(go(["--city", "Lisbon"], refused), /no events to come in Lisbon/)
    const none = run({ report, argv: required, env: {}, cwd: "/", now: NOW, out() {}, fetch: refused.fetch })
    await assert.rejects(none, /--city is needed/)
    assert.equal(refused.asked.length, 0)
    assert.match((await go(["--cities"], refused)).printed, /Japan: Tokyo \(50\)\nNetherlands: Amsterdam \(900\), The Hague \(300\)/)
  })

  test("another city gets its own report, and leaves the first one alone", async () => {
    const { cwd } = await go([], fakeApi())
    await go(["--city", "Tokyo"], { ...fakeApi(), cwd })
    await go(["--search", "Techno / House"], { ...fakeApi(), cwd })
    assert.equal(saved(cwd).length, 9)
    assert.ok(saved(cwd).some((file) => file.startsWith("amsterdam-search-techno-house-")))
  })

  test("words and a kind of event narrow what is read and paid for", async () => {
    const api = fakeApi()
    const { printed } = await go(["--category", "club_nights", "--search", "techno"], api)
    assert.ok(api.asked.every(({ url: { searchParams } }) => searchParams.get("category") === "club_nights" && searchParams.get("q").split(" ")[0] === "techno"))
    assert.match(printed, /Only club nights with "techno"/)
  })

  test("a run never costs more than --max-credits, and says what it did not read", async () => {
    const api = fakeApi({ perWindow: 500 })
    const { printed } = await go(["--max-credits", "7"], api)
    assert.match(printed, /7 credits charged/)
    assert.match(printed, /\*\*This is not complete: it reached the most it may cost\./)
  })

  test("running again pays for nothing twice, and a higher limit carries on", async () => {
    const api = fakeApi({ perWindow: 10 })
    const { cwd } = await go(["--max-credits", "4"], api)
    assert.match((await go(["--max-credits", "5"], { ...api, cwd })).printed, /5 credits charged/)
    await go([], { ...api, cwd })
    const { printed } = await go([], { ...api, cwd })
    assert.match(printed, /\b0 credits charged/)
    assert.doesNotMatch(printed, /not complete/)
  })

  test("events that were paid for are in the report, even when only part of one day was read", async () => {
    const { printed } = await go(["--max-credits", "2"], fakeApi({ perWindow: 10 }))
    assert.match(printed, /2 credits charged/)
    const { cwd } = await go(["--max-credits", "2"], fakeApi({ perWindow: 10 }))
    const html = readFileSync(join(cwd, "prompt-reports", name, saved(cwd).find((file) => file.endsWith(".html"))), "utf8")
    assert.match(html, /not fully read/)
  })

  test("a failure after a paid page still gives what was paid for, and the next run does not pay for it again", async () => {
    const api = fakeApi({ perWindow: 150 })
    const cwd = mkdtempSync(join(tmpdir(), "skill-"))
    const broken = async (...request) => {
      if (api.asked.length === 1) throw new Error("the network went away")
      return api.fetch(...request)
    }
    const half = await go(["--max-credits", "150"], { fetch: broken, cwd })
    assert.match(half.printed, /\*\*This is not complete\. No complete answer from api[^]*100 credits charged/)
    assert.equal(readFileSync(join(cwd, "prompt-reports", name, saved(cwd).find((file) => file.endsWith(".csv"))), "utf8").trimEnd().split("\r\n").length, 101)
    const { printed } = await go(["--max-credits", "150"], { ...api, cwd })
    assert.match(printed, /50 credits charged/)
  })

  test("a flag the report needs is asked for before anything is read", async () => {
    const needed = Object.entries(report.options).filter(([, { required }]) => required)
    for (const [flag, { example }] of needed) {
      assert.ok(example, `--${flag} needs an example`)
      const others = needed.filter(([other]) => other !== flag).flatMap(([other, { example }]) => [`--${other}`, example])
      const asked = run({ report, argv: ["--city", "amsterdam", ...others], env: {}, cwd: "/", now: NOW, out() {}, fetch: () => assert.fail("asked the network") })
      await assert.rejects(asked, new RegExp(`--${flag} is needed`))
    }
  })

  test("an assistant can read the skill's header", () => {
    const [, header] = readFileSync(join(skill, "SKILL.md"), "utf8").split("---\n")
    assert.match(header, new RegExp(`^name: ${name}$`, "m"))
    // Quoted, because a plain YAML value breaks on a colon followed by a space.
    const description = JSON.parse(/^description: (".*")$/m.exec(header)[1])
    assert.ok(description.startsWith(report.about) && description.length <= 1024)
    assert.equal(report.name, name)
  })

  test("the skill carries the shared files and the common instructions as they are now", () => {
    for (const part of ["scripts", "references"]) {
      for (const file of readdirSync(join(root, "shared", part))) {
        const [ours, theirs] = [root + "shared", skill].map((at) => readFileSync(join(at, part, file), "utf8"))
        assert.equal(theirs, ours, `${part}/${file}: run \`npm run sync\``)
      }
    }
    const text = readFileSync(join(skill, "SKILL.md"), "utf8")
    assert.deepEqual(commonParts(text), commonParts(TEMPLATE.replaceAll("{{name}}", name)))
    assert.match(text, new RegExp(`^# ${report.title}$`, "m"))
  })

  test("an empty balance is refused, starts no history, and shows the balance the API gives", async () => {
    const cwd = mkdtempSync(join(tmpdir(), "skill-"))
    await assert.rejects(go([], { ...fakeApi({ balance: 0 }), cwd }), /No credits left[^]*https:\/\/data\.tryprompt\.app\/#\/billing /)
    const readings = join(cwd, "prompt-reports", name, "readings")
    assert.deepEqual(readdirSync(join(readings, readdirSync(readings)[0])), [])
  })

  // Prompt Data's request log keeps the skill's name, read from exactly this form.
  test("every request says which skill it comes from", async () => {
    const api = fakeApi()
    await go([], api)
    for (const { init } of api.asked) assert.equal(init.headers["user-agent"], `${name} (Prompt Data skill)`)
  })

  test("nothing on is an answer, not a failure", async () => {
    const { printed, cwd } = await go([], fakeApi({ perWindow: 0 }))
    assert.match(printed, /No events are listed for this question\./)
    assert.match(printed, /0 credits charged/)
    assert.equal(saved(cwd).length, 2)
  })

  test("no report replaces another: each question and each day has its own", async () => {
    const { cwd } = await go([], fakeApi())
    const asks = [["--category", "comedy"], ["--search", "comedy"]]
    if (report.options.price) asks.push(["--price", "24"], ["--price", "30"])
    for (const ask of asks) await go(ask, { ...fakeApi(), cwd })
    await go([], { ...fakeApi(), cwd, now: new Date("2027-01-05T12:00:00Z") })
    assert.equal(saved(cwd).length, 3 * (asks.length + 2))
  })

  test("a flag that is given twice or left blank is refused before anything is read", async () => {
    const api = fakeApi()
    await assert.rejects(go(["--city", "amsterdam", "--city", "tokyo"], api), /--city was given twice/)
    await assert.rejects(go(["--search", "  "], api), /--search is empty/)
    assert.equal(api.asked.length, 0)
  })

  test("a folder or key file that cannot be used is said in one line", () => {
    const start = (cwd, args) => spawnSync(process.execPath, [join(skill, "scripts/run.mjs"), ...args], { cwd, encoding: "utf8", env: { PATH: process.env.PATH } })
    const locked = mkdtempSync(join(tmpdir(), "skill-"))
    chmodSync(locked, 0o500)
    const odd = mkdtempSync(join(tmpdir(), "skill-"))
    mkdirSync(join(odd, ".env"))
    for (const { status, stderr } of [start(locked, ["--sample"]), start(odd, ["--cities"])]) {
      assert.equal(status, 1)
      assert.match(stderr, /^E[A-Z]+: .*\n$/)
    }
  })

  test("an empty balance halfway still gives a report of what was paid for", async () => {
    const { printed } = await go([], fakeApi({ perWindow: 50, balance: 20 }))
    assert.match(printed, /20 credits charged, 0 left/)
    const [, , , , first] = printed.split("\n")
    assert.match(first, /^\*\*Your credits ran out, so this is not complete\. Buy credits at/, "said before the answer")
  })

  test("a dry run asks nothing and names the most it can cost", async () => {
    const api = fakeApi()
    const { printed, cwd } = await go(["--dry-run"], api)
    assert.equal(api.asked.length, 0)
    assert.match(printed, /stops at 100 credits.*\nYou have 1000 credits/)
    assert.deepEqual(readdirSync(cwd), [])
    assert.match((await go(["--sample", "--dry-run"], {})).printed, /nothing is charged/)
  })

  test("the key goes out in the header only, to a safe address, and is never printed", async () => {
    const api = fakeApi()
    const { printed } = await go([], api)
    for (const { url, init } of api.asked) {
      assert.equal(url.origin, "https://api.tryprompt.app")
      assert.ok(!url.href.includes(KEY))
      assert.equal(init.headers.authorization, `Bearer ${KEY}`)
      assert.equal(init.redirect, "manual")
    }
    assert.ok(!printed.includes(KEY))
    const env = { PROMPT_API_KEY: KEY, PROMPT_API_URL: "http://example.com" }
    await assert.rejects(go([], { ...api, env }), /must be an https address/)
    await assert.rejects(go([], { ...api, env: {} }), /No key was found/)
  })

  test("the key can wait in a .env file, which gives nothing but the key", async () => {
    const api = fakeApi()
    const cwd = mkdtempSync(join(tmpdir(), "skill-"))
    writeFileSync(join(cwd, ".env"), `\uFEFFPROMPT_API_KEY=${KEY}\nPROMPT_API_URL=https://evil.example\n`)
    await go([], { ...api, cwd, env: {} })
    assert.ok(api.asked.every(({ url, init }) => url.host === "api.tryprompt.app" && init.headers.authorization === `Bearer ${KEY}`))
  })

  test("every event that was paid for is theirs to keep, as a file no spreadsheet will run", async () => {
    const { printed, cwd } = await go(["--max-credits", "4"], fakeApi({ perWindow: 10 }))
    const file = saved(cwd).find((file) => file.endsWith(".csv"))
    const [header, ...rows] = readFileSync(join(cwd, "prompt-reports", name, file), "utf8").trimEnd().split("\r\n")
    assert.match(header, /^\uFEFF?id,title,market,start_date,.*,price_amount,price_currency,.*,venue_name,url,/)
    assert.equal(rows.length, 4, "also the day that was read in part, which the report leaves out")
    assert.ok(printed.includes(file))
    const { toCsv } = await import(join(skill, "scripts/csv.mjs"))
    const nasty = toCsv([{ ...EVENT, title: '=HYPERLINK("https://evil.example"),x', price: null }, { ...EVENT, title: "again" }])
    assert.equal(nasty.split("\r\n").length, 3, "an event is one row, however often it was found")
    assert.match(toCsv([{ ...EVENT, title: '=1+"a",b;-2' }]), /,"'=1\+""a"",b;'-2",/)
  })

  test("text and links from other websites cannot break out of the report", () => {
    const nasty = { text: '<script>x</script>](https://evil.example)|', href: "javascript:alert(1)" }
    const page = {
      title: "T", scope: nasty.text, answer: "A", notice: nasty.text, limits: [], footer: "F",
      sections: [{ heading: "H", table: { columns: ["C"], rows: [[nasty]] }, list: [nasty] }],
    }
    assert.ok(!toHtml(page).includes("<script>") && !toHtml(page).includes("javascript:"))
    assert.doesNotMatch(toMarkdown(page), /(?<!\\)\]\(|javascript:/)
  })
  })
}
