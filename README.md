# <img src=".github/prompt-data.png" width="36" alt=""> Prompt Data skills

Ask your assistant a question about events and get a report you can check. The seven skills work with Claude Code, Codex, Cursor and other assistants that support agent skills.

**Preview** · All seven skills run on the included sample data without an account or a key. Public access to live listings is pending. The examples below use invented events.

## Try it in a minute

With [Node.js](https://nodejs.org) 22.20 or newer, run this from your project folder.

```sh
npx skills add tryprompt/event-data-skills
```

Choose your assistant and the date clash checker. Then ask it a question.

> Show me the date clash checker with sample events. Which night has fewer competing events?

You can also run the sample directly from a clone of this repository.

```sh
node skills/date-clash-checker/scripts/run.mjs --sample
```

Open the HTML report in `prompt-reports/date-clash-checker/`, paste the Markdown into a message, or check the individual listings in the CSV.

## Choose a question

| You ask | You get | Skill |
|---|---|---|
| "Which evenings is there something on near us?" | The evenings to plan for, the start times, and the evenings with nothing listed. [Example](examples/evening-planner.md) | [`evening-planner`](skills/evening-planner/SKILL.md) |
| "Which Saturday in January is best for our club night in Amsterdam?" | How your night stands among the Saturdays around it, or two nights side by side. [Example](examples/date-clash-checker.md) | [`date-clash-checker`](skills/date-clash-checker/SKILL.md) |
| "We want to charge €24. What do places like ours ask?" | Where your price stands at the places you name, and every event it was compared with. [Example](examples/ticket-price-check.md) | [`ticket-price-check`](skills/ticket-price-check/SKILL.md) |
| "Our club night is on 13 March. When do others put theirs online?" | When Prompt first saw similar events, counted back from your date. [Example](examples/announcement-timing.md) | [`announcement-timing`](skills/announcement-timing/SKILL.md) |
| "Follow the concerts in Amsterdam from 15 to 24 January. What sold out?" | What is sold out now. Run it again on later days to see what changed. [Example](examples/sellout-tracker.md) | [`sellout-tracker`](skills/sellout-tracker/SKILL.md) |
| "Which techno artists are near Amsterdam around 23 January, and could add a night?" | Who plays nearby in the days around it, with no show found that night. [Example](examples/artist-nearby.md) | [`artist-nearby`](skills/artist-nearby/SKILL.md) |
| "Draft the events section of my Amsterdam newsletter for next weekend." | The events by day, with times, prices and links. [Example](examples/whats-on-newsletter.md) | [`whats-on-newsletter`](skills/whats-on-newsletter/SKILL.md) |


## Use your own API key

When you have access to Prompt Data, set `PROMPT_API_KEY` in your environment or put it in a local `.env` file in the folder where you run the skill. Keep that file out of Git. Never paste the key into a chat, a report or an issue.

A free city lookup checks that the key works. Run these commands from a clone of this repository.

```sh
node skills/whats-on-newsletter/scripts/run.mjs --cities
node skills/whats-on-newsletter/scripts/run.mjs --city amsterdam --dry-run --max-credits 5
```

Remove `--dry-run` to generate the report. With an assistant, give it your budget in the question.

> Draft an Amsterdam events newsletter for next weekend. Show me the cost first. Spend at most five credits.

Each new event costs one credit. The Artist nearby skill can also request line-ups for two additional credits when available. The same events and extras are free to read again for 30 days.

**The limit applies per run.** With a five-credit limit, the first run might stop after five events. A second run can read those five for free and spend five more credits on new listings. The default limit is 100 credits per run. The report tells you when it could only cover part of the question.

## What you can choose

Use your own words.

| | For example |
|---|---|
| City | "in Amsterdam" |
| Dates | "next weekend", "the first half of March" |
| Kind of event | "only comedy", "only club nights" |
| A genre, place or name | "only techno", "only at the venue I name" |
| The most it may cost | "spend at most 40 credits" |

- **Which cities?** Ask "Which cities can I use?" The list is free, needs your key, and says how many
  events each one has. We start with Amsterdam. Smaller places are listed under their region: Eindhoven
  is in Zuidoost-Brabant.
- **Several cities, or a country?** A report covers one city, except Artist nearby, which reads the
  cities around yours. Ask for more and your assistant makes one report for each, then compares them. Every city costs its own credits.
- **Which kinds?** Ask "Which kinds of event can I choose?" for the list. There are kinds for music,
  theatre, comedy, art, film, talks, food, sport, children and more.
- **Which dates?** Up to a year at a time. Far ahead there is less to find, because many events are
  not announced yet. Announcement timing always reads the next two weeks, and counts back from your
  own date.


## What you get

Each skill saves its report as HTML and Markdown in `prompt-reports/`. If it read any events, it also writes a CSV with the listings, links and sources. The `price_amount` column uses minor currency units, so 2900 means €29 for a price in euros.

An empty result tells you what the sources returned. You may still need to check with the venue. A missing price or time stays unknown.

## For developers

Use the [API reference](shared/references/prompt-data.md) to see the filters and fields. With an active key, this request lists the available markets for free.

```sh
curl -fsS "https://api.tryprompt.app/v1/markets" -H "Authorization: Bearer $PROMPT_API_KEY"
```

Run any skill with `--help` for the supported options. Run `npm test` to check the skills locally.

In Claude Code you can install the whole collection as a plugin.

```text
/plugin marketplace add tryprompt/event-data-skills
/plugin install event-data-skills@event-data-skills
```

[Contributing](CONTRIBUTING.md) · [MIT license](LICENSE)
