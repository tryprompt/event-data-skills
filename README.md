# <img src=".github/prompt-data.png" width="36" alt=""> Prompt Data event skills

Compare dates for a show, check ticket prices or draft a local newsletter. Run these seven skills in your terminal or with Claude Code, Codex or Cursor.

## Try a report

Try it with sample events. You need [Node.js 22.20+](https://nodejs.org/) and Git. No account or key required.

```sh
npx tryprompt/event-data-skills sample
```

**Which Saturday has fewer events?** The [sample report](examples/date-clash-checker.md) shows two on 6 February and four on 23 January. Open `prompt-reports/date-clash-checker/sample.html` or use the Markdown and CSV files alongside it.

## Install in your AI assistant

```sh
npx skills add tryprompt/event-data-skills
```

Select your assistant and `date-clash-checker`, then ask it a question.

> Use sample events to compare five Saturdays. Which date would you pick for a club night, and why?

| Ask your assistant | See a sample |
| --- | --- |
| Which nights should we staff up for nearby shows? | [Evening planner](examples/evening-planner.md) |
| How does a €24 ticket compare with similar concerts? | [Ticket prices](examples/ticket-price-check.md) |
| How far ahead does Prompt first see similar events? | [Announcement timing](examples/announcement-timing.md) |
| Which shows sold out since my last check? | [Sell-out tracker](examples/sellout-tracker.md) |
| Which artists are playing near Amsterdam next weekend? | [Artists nearby](examples/artist-nearby.md) |
| Draft a guide to this week's live music, with times and links. | [Newsletter](examples/whats-on-newsletter.md) |

## Use live listings

**Public API access is pending.** The samples use invented events.

Already have a key? Add `.env` to `.gitignore` and run setup in your project folder.

```sh
npx tryprompt/event-data-skills setup
```

Paste the key at the hidden setup prompt, never in chat. Setup creates `.env`. If it already exists, add `PROMPT_API_KEY=your_key_here` directly to that file.

Check your key and preview the cost of an Amsterdam newsletter for free.

```sh
npx tryprompt/event-data-skills cities
npx tryprompt/event-data-skills whats-on-newsletter --city amsterdam --max-credits 5 --dry-run
```

Remove `--dry-run` to spend **up to 5 credits per run**. Rereading an event is free for 30 days. A repeat run can still find new events at 1 credit each.

[API reference](shared/references/prompt-data.md) · [Contributing](CONTRIBUTING.md) · [MIT license](LICENSE)
