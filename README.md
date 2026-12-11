# Cover Note

**Hand over your work before the break.** Paste the notes you would leave on your last afternoon and get a day by day handover that the person covering you opens every morning. Every item quotes your own words, and the server deletes anything it cannot find in your notes.

Built for Netlify Unwrapped 2026, Week 2 (work tools), on **Netlify AI Gateway** and **Netlify Database**.

Live site: https://cover-note.netlify.app

Live cover link from a sample: [`/h/jb47gc3zs6`](https://cover-note.netlify.app/h/jb47gc3zs6). Use "Preview any morning of the break" to see what the cover sees on each day.

![Cover Note: a handover written from messy notes, with a calendar of the time away and items that quote the notes](docs/screenshot.png)

## What it does

1. **Write.** Paste your notes, your away dates and who covers you. Bullet points and half sentences are fine.
2. **Check.** The model returns structured items: due on a date, routine, waiting on someone, do not touch, already decided, who to ask, plus questions you should answer before you log off. Each item must carry an exact quote from your notes. The server finds that quote in the original text and strikes the item if it is not there. A due date is kept only when its quote actually talks about time.
3. **Share.** One click saves the handover under a random link. Your cover opens it each morning and sees what is due today, what is overdue, the next three days and the routines. Ticks are saved with their time, so when you are back the page says what happened while you were away.

## How each Netlify primitive is used

| Feature you see | How it works |
|---|---|
| Structured handover from messy notes | Netlify AI Gateway calls `gemini-3.1-flash-lite` with a JSON response format. Netlify injects the key and base URL, so there is no provider account |
| Every line quotes the notes | `verify()` in [`netlify/lib/draft.mts`](netlify/lib/draft.mts) normalises case, spacing and quote marks, finds each quote in the original notes and keeps its exact offsets. Items without a match are struck and listed |
| Dates you can trust | Dates are resolved against the away window and dropped when the quote has no time words, so "box-7" never becomes the 7th |
| Highlights in your notes | The stored offsets mark every quoted line in the original text |
| One model call per set of notes | `draft_cache` in Netlify Database, keyed by a SHA-256 of the normalised notes and dates |
| Cover link | `handovers` and `handover_items` rows with a random ten character id |
| Ticks and the "what happened" log | `handover_items.done` plus `handover_events`, read back in time order |
| Limits that keep it free | `rate_events` with salted SHA-256 hashes of addresses, never raw IPs, plus a daily cap on model calls |
| Delete | Only the browser that created a link holds its owner key. The database stores a hash of it |

Schema: [`netlify/database/migrations`](netlify/database/migrations), applied by Netlify on deploy.

## Honest states

- Notes too short or too long, missing or reversed dates: the composer says exactly what to fix.
- Nothing in the reply could be proven: no handover is shown, and the page says how many items were struck.
- Rate limited or daily model budget used up: the wait time is shown, and cached samples and saved links keep working.
- AI Gateway busy or down: nothing is saved and the page says so.
- Wrong, deleted or expired link: a clear not found page.

## Privacy

Notes are sent to the model through Netlify AI Gateway. The verified draft is cached for 14 days. Notes are stored with a handover only when you create a cover link, and every handover is removed 45 days after the return date. Anyone with a link can read it and tick items.

## Run it locally

```sh
npm install
npm test
netlify dev
```

`netlify dev` starts a local Postgres for Netlify Database. Apply the schema with `npm run db:migrate`.

## Credits

Layout adapted from [Editorial by HTML5 UP](https://html5up.net/editorial), licensed CC BY 3.0 (see `public/LICENSE-editorial.txt`). Icons from Font Awesome Free. Fonts: Roboto Slab and Open Sans.

Developed by [KutluhanEth](https://kutluhaneth.com). Code under the MIT License.
