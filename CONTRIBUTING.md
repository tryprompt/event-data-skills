# Add a skill

```sh
npm run new -- venue-watch "Venue watch" "Shows what a venue added this week."
```

You get a working skill with a sample, an example and tests. Then:

1. Write your question in its `scripts/report.mjs`: which days to read, and how the events become a
   report. The city, the kind of event, the search and the credit limit are done for you.
2. Fill in the `…` in its `SKILL.md`, in the words people would use. What every skill
   shares comes from `template/SKILL.md.template`.
3. Add it to the table in the README, with a question someone would really ask.
4. `npm run sync && npm test`

Read no more days than the answer needs: each new event costs the person a credit.

Change the shared instructions in `template/SKILL.md.template` and the files in `shared/` only there. `npm run sync` copies them into every skill, because installing
a skill takes its own folder and nothing beside it.

Keep a `SKILL.md` short, about 350 words with its header: say what a good answer is and what the assistant cannot know, not how to work.
We tested this in December 2026 with Claude Opus 5.6, on the same questions, scored blind: 200 to 300 words gave better
answers than 1,000, and a word limit on the answer made it leave out events that mattered. A smaller model was not tested. What a flag does belongs in
`--help`, and what a result means in the report itself, where every assistant sees it.
