import { test } from "node:test";
import assert from "node:assert/strict";
import { checkAway, locate, normalizeWithMap, parseJson, quoteMentionsTime, verify } from "../netlify/lib/draft.mts";
import { parseInput } from "../netlify/lib/request.mts";

const notes = `- code freeze starts Dec 21. nothing merges to main after that
- do not touch the old billing cron on box-7, it breaks invoices
- for anything about the k8s cluster ask Sam`;
const away = { from: "2026-12-19", until: "2027-01-05" };

test("normalize keeps a map back to the original text", () => {
  const n = normalizeWithMap("A  “B”\n\tc");
  assert.equal(n.text, 'a "b" c');
  assert.equal(n.map.length, n.text.length);
});

test("locate finds quotes despite case, spacing and quote style", () => {
  const hit = locate(notes, "Code  freeze starts Dec 21.");
  assert.ok(hit);
  assert.equal(notes.slice(hit!.start, hit!.end), "code freeze starts Dec 21.");
  assert.equal(locate(notes, "freeze starts on Dec 21"), null);
});

test("locate tolerates a missing final period", () => {
  const hit = locate(notes, "nothing merges to main after that.");
  assert.ok(hit);
});

test("verify strikes items whose quote is not in the notes", () => {
  const d = verify(
    {
      headline: "Freeze and fragile jobs.",
      items: [
        { kind: "due", title: "Respect the freeze", detail: "x", due: "2026-12-21", quote: "code freeze starts Dec 21" },
        { kind: "careful", title: "Leave box-7 alone", quote: "do not touch the old billing cron on box-7" },
        { kind: "contact", title: "Ask Sam", owner: "Sam", quote: "about the k8s cluster ask Sam" },
        { kind: "due", title: "Invented", due: "2026-12-30", quote: "deploy the new website on Dec 30" },
        { kind: "party", title: "Bad kind", quote: "code freeze starts Dec 21" },
      ],
      questions: [{ text: "Who owns box-7?", quote: "the old billing cron on box-7" }, { text: "Made up", quote: "nobody said this" }],
    },
    notes,
    away,
  );
  assert.equal(d.items.length, 3);
  assert.deepEqual(d.items.map((i) => i.kind), ["due", "careful", "contact"]);
  assert.equal(d.items[0].due, "2026-12-21");
  assert.equal(d.questions.length, 1);
  assert.deepEqual(d.struck.map((s) => s.reason).sort(), ["bad_kind", "quote_not_found", "quote_not_found"]);
});

test("a due date without time words in its quote is dropped", () => {
  const d = verify({ items: [{ kind: "due", title: "Cron", due: "2026-12-22", quote: "do not touch the old billing cron on box-7" }] }, notes, away);
  assert.equal(d.items[0].due, null);
  assert.equal(d.items[0].kind, "waiting");
  assert.equal(d.datesDropped, 1);
});

test("dates far outside the away window are dropped", () => {
  const d = verify({ items: [{ kind: "due", title: "Freeze", due: "2028-12-21", quote: "code freeze starts Dec 21" }] }, notes, away);
  assert.equal(d.items[0].due, null);
});

test("time words are recognised", () => {
  assert.ok(quoteMentionsTime("by Friday"));
  assert.ok(quoteMentionsTime("on the 22nd"));
  assert.ok(!quoteMentionsTime("ask Sam about it"));
});

test("away dates are checked", () => {
  assert.equal(checkAway(away), null);
  assert.equal(checkAway({ from: "2026-12-19", until: "2026-12-10" }), "dates_reversed");
  assert.equal(checkAway({ from: "2026-12-01", until: "2027-02-10" }), "away_too_long");
  assert.equal(checkAway({ from: "2026-02-30", until: "2026-03-02" }), "bad_dates");
});

test("model replies are parsed with or without a fence", () => {
  assert.deepEqual(parseJson('```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(parseJson('{"a":2}'), { a: 2 });
  assert.equal(parseJson("no json"), null);
});

test("composer input is validated honestly", () => {
  assert.deepEqual(parseInput({ notes: "short", awayFrom: "2026-12-19", awayUntil: "2027-01-05" }), { ok: false, state: "too_short" });
  const ok = parseInput({ notes: "x".repeat(80), awayFrom: "2026-12-19", awayUntil: "2027-01-05", fromLabel: "<b>Mira</b>" });
  assert.ok(ok.ok && ok.input.from === "bMira/b");
});

test("two contacts on one line are both kept", () => {
  const d = verify({ items: [
    { kind: "contact", title: "Ask Sam about k8s", owner: "Sam", quote: "for anything about the k8s cluster ask Sam" },
    { kind: "contact", title: "Ask Sam again", owner: "Sam", quote: "for anything about the k8s cluster ask Sam" },
    { kind: "contact", title: "Ask Lena", owner: "Lena", quote: "for anything about the k8s cluster ask Sam" },
  ] }, notes, away);
  assert.equal(d.items.length, 2);
  assert.equal(d.struck[0].reason, "duplicate");
});
