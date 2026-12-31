# The Prompt Data API

What this skill reads, for when a question needs something the report does not show.

```sh
curl "https://api.tryprompt.app/v1/events?market=amsterdam&from=2027-01-23&to=2027-01-23&limit=5" \
  -H "Authorization: Bearer $PROMPT_API_KEY"
```

One credit for each event, so this costs at most 5. An event you paid for is free to read again for 30
days, updates included, in any request. `GET /v1/markets` lists the cities and is free: `key`, `name`, `country`, `timezone`, `lat`, `lon` and the number of `events` to come. The full description, without a key, is at
https://api.tryprompt.app/openapi.json.

## What you can ask for

| Parameter | Meaning |
|---|---|
| `market` | The city's `key`, as `/v1/markets` gives it: `denhaag`, `new_york`. Required, and one at a time: a country is one request for each of its cities. |
| `from`, `to` | The first and last day an event may start, like `2027-01-23`, at most 366 days. Without `from`: today, in that city. |
| `category` | A kind of event, like `music` or `comedy`. `node scripts/run.mjs --help` lists every one. |
| `status` | `scheduled`, `cancelled` or `postponed`. |
| `venue` | A venue's id, from an event's `venue.id`. |
| `q` | Words in the title, the place, a genre or a category. |
| `include` | Extras to add, with commas: `lineup`, `visit`, `history`. Each costs more: see below. |
| `limit` | 1 to 100 events a page. |
| `cursor` | `meta.next_cursor` of the page before. Null there means that was the last page. |

## What comes back

`data` holds the events. `meta.count` is how many there are, `meta.credits` what this request cost:
only the events and extras you had not paid for in the last 30 days. The header `prompt-credits-remaining` is your
balance. When it runs short you get a shorter page with a `next_cursor`. A 402 means the next event is a
new one and there is nothing left to pay for it. An empty answer and a failed request cost nothing.

An exhibition or festival is found on its first day only. One that opened before `from` is not in
the answer, even if it is still on.

## Extras

An extra costs credits on top of the event, only for an event that holds it, and is then free to read
again for 30 days too. `extras` on every event says which it holds, for nothing.

| Extra | Credits | What it adds |
|---|---|---|
| `lineup` | 2 | Who performs, as the organiser prints it: `name`, and `day`, `starts_at`, `room` and `cancelled`. |
| `visit` | 1 | End time, ticket types, sale dates, languages, ages and access. |
| `history` | 2 | What changed in the start, status, tickets or price, and when. Kept since 30 December 2026. |

There is no search by performer. `q` finds a name in a title, not in a line-up.

## What an event holds

| Field | Meaning |
|---|---|
| `id`, `title`, `market`, `url` | The event, and the page to link to. |
| `start_date` | The day it starts, in the city's own time. |
| `start_at` | The time it starts. Null when the source gives no time. |
| `end_date` | The last day of a run. Null for a single event. |
| `date_rule` | The rule the venue states, like `Every third Monday of the month`, when the date was worked out from it. Say to check with the venue that it is on. Null when the source gives the date itself, or a programme's first and last day and the weekdays between. |
| `status` | `scheduled`, `cancelled` or `postponed`. |
| `availability` | `on_sale`, `selling_fast` or `sold_out`. Null is unknown. |
| `price` | `amount` in the smallest unit of `currency` (1750 is €17.50, and ¥1,750), and `qualifier`: `exact`, or `from` for the lowest price. 0 is free. Null is unknown. |
| `subject`, `format`, `genres`, `categories` | What it is. |
| `venue` | `id` and `name`. |
| `source` | Who published it: `name`, `url`, and the `attribution` to print if there is one. |
| `extras` | Which extras it holds. |
| `first_seen_at` | When Prompt first held the listing. Can be null. |
| `last_changed_at` | When the source last gave a different listing. |
