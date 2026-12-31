# <img src=".github/prompt-data.png" width="36" alt=""> Prompt Data event skills

Compare dates for a show, check ticket prices or draft a local newsletter. Run these seven skills in your terminal or with Claude Code, Codex or Cursor.

## Try a free report

Compare five Saturdays using made-up events. All you need is [Node.js 22.20+](https://nodejs.org/) and Git.

```sh
npx tryprompt/event-data-skills sample
```

The [sample report](examples/date-clash-checker.md) finds **two events on 6 February and four on 23 January**. Open `prompt-reports/date-clash-checker/sample.html` or use the Markdown and CSV files alongside it.

## Install in your AI assistant

```sh
npx skills add tryprompt/event-data-skills
```

Select your assistant and all seven skills. Start with this question.

> Use sample events to compare five Saturdays. Which date would you pick for a club night, and why?

| Ask your assistant | See a sample |
| --- | --- |
| Which nights should we staff up for nearby shows? | [Evening planner](examples/evening-planner.md) |
| How does a €24 ticket compare with similar concerts? | [Ticket prices](examples/ticket-price-check.md) |
| How far ahead does Prompt first see similar events? | [Announcement timing](examples/announcement-timing.md) |
| Which shows sold out since my last check? | [Sell-out tracker](examples/sellout-tracker.md) |
| Which artists are playing near Amsterdam next weekend? | [Artists nearby](examples/artist-nearby.md) |
| Draft a guide to this week's live music, with times and links. | [Newsletter](examples/whats-on-newsletter.md) |

## Save your API key

**Public API access is pending.** All seven samples work without a key.

If you already have a key, run setup in your project folder. In Git projects, first make sure `.env` is untracked and listed in `.gitignore`.

```sh
npx tryprompt/event-data-skills setup
```

Paste the key at the hidden prompt, never in chat. Setup saves `PROMPT_API_KEY` in a new `.env` file. If you already have a private `.env`, add `PROMPT_API_KEY=your_key_here` there instead.

Check your key and preview the cost of an Amsterdam newsletter for free.

```sh
npx tryprompt/event-data-skills cities
npx tryprompt/event-data-skills whats-on-newsletter --city amsterdam --max-credits 5 --dry-run
```

Remove `--dry-run` to spend **up to 5 credits per run**. Rereading an event is free for 30 days. A repeat run can still find new events at 1 credit each.

[API reference](shared/references/prompt-data.md) · [Contributing](CONTRIBUTING.md) · [MIT license](LICENSE)
