import { createHash } from "node:crypto";

export const MODEL = "gemini-3.1-flash-lite";
export const DRAFT_VERSION = "v2";
export const MIN_NOTES = 60;
export const MAX_NOTES = 6000;
export const MAX_ITEMS = 24;
export const MAX_QUESTIONS = 5;
export const MAX_AWAY_DAYS = 31;

export const KINDS = ["due", "routine", "waiting", "decision", "careful", "contact"] as const;
export type Kind = (typeof KINDS)[number];

export type Item = {
  kind: Kind;
  title: string;
  detail: string | null;
  owner: string | null;
  due: string | null;
  quote: string;
  start: number;
  end: number;
};
export type Question = { text: string; quote: string; start: number; end: number };
export type Struck = { title: string; reason: "quote_not_found" | "quote_too_short" | "bad_kind" | "duplicate" | "over_limit" };
export type Draft = {
  headline: string;
  items: Item[];
  questions: Question[];
  struck: Struck[];
  datesDropped: number;
};

export type Away = { from: string; until: string };

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function validDate(v: unknown): v is string {
  if (typeof v !== "string" || !DATE_RE.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

export function dayDiff(a: string, b: string) {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/** Checks the away dates a visitor typed. Returns an error code or null. */
export function checkAway(away: Partial<Away>): string | null {
  if (!validDate(away.from) || !validDate(away.until)) return "bad_dates";
  const days = dayDiff(away.from, away.until);
  if (days < 0) return "dates_reversed";
  if (days > MAX_AWAY_DAYS) return "away_too_long";
  return null;
}

/**
 * Lowercases, folds curly quotes and dashes, and collapses whitespace, while
 * remembering where every kept character came from in the original text.
 */
export function normalizeWithMap(text: string) {
  let out = "";
  const map: number[] = [];
  let lastSpace = true;
  for (let i = 0; i < text.length; i++) {
    let ch = text[i];
    if (/[\u2018\u2019\u201A\u2032`]/.test(ch)) ch = "'";
    else if (/[\u201C\u201D\u201E\u2033]/.test(ch)) ch = '"';
    else if (/[\u2010-\u2015\u2212]/.test(ch)) ch = "-";
    else if (ch === "\u2026") ch = ".";
    if (/\s/.test(ch)) {
      if (lastSpace) continue;
      out += " ";
      map.push(i);
      lastSpace = true;
      continue;
    }
    out += ch.toLowerCase();
    map.push(i);
    lastSpace = false;
  }
  return { text: out, map };
}

function stripEdges(q: string) {
  return q.trim().replace(/^["'\u201C\u2018\s.,;:]+|["'\u201D\u2019\s,;:]+$/g, "").replace(/^(\.\.\.|\u2026)|(\.\.\.|\u2026)$/g, "").trim();
}

/** Finds a quote in the notes, ignoring case, quote style and spacing. Returns offsets in the original notes. */
export function locate(notes: string, quote: string): { start: number; end: number; text: string } | null {
  const q = stripEdges(quote);
  if (!q) return null;
  const hay = normalizeWithMap(notes);
  const needle = normalizeWithMap(q).text.trim();
  if (!needle) return null;
  let at = hay.text.indexOf(needle);
  if (at < 0) {
    // The model sometimes drops a trailing period. Try once without it.
    const alt = needle.replace(/[.!?]+$/, "");
    if (alt.length < needle.length && alt) at = hay.text.indexOf(alt);
    if (at < 0) return null;
    const start = hay.map[at];
    const end = hay.map[at + alt.length - 1] + 1;
    return { start, end, text: notes.slice(start, end) };
  }
  const start = hay.map[at];
  const end = hay.map[at + needle.length - 1] + 1;
  return { start, end, text: notes.slice(start, end) };
}

const DATE_WORDS =
  /\b(\d{1,2}(st|nd|rd|th)|\d{1,2}[\/.]\d{1,2}|\d{4}-\d{2}-\d{2}|jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sep(t|tember)?|oct(ober)?|nov(ember)?|dec(ember)?|mon(day)?|tue(s|sday)?|wed(nesday)?|thu(rs|rsday)?|fri(day)?|sat(urday)?|sun(day)?|today|tomorrow|tonight|eod|eow|weekend|week|month|christmas|xmas|new year'?s?|nye|holidays?|q[1-4]|before i (leave|go)|while i'?m (out|away)|when i'?m back|first day back)\b/i;

/** A due date is kept only when the quoted words actually talk about time. */
export function quoteMentionsTime(quote: string) {
  return DATE_WORDS.test(quote);
}

function clean(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const s = v.replace(/\s+/g, " ").trim();
  if (!s) return null;
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}

/** Pulls the first JSON object out of the model's reply, with or without a code fence. */
export function parseJson(text: string): any | null {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[1] : text;
  const first = body.indexOf("{");
  const last = body.lastIndexOf("}");
  if (first < 0 || last <= first) return null;
  try {
    return JSON.parse(body.slice(first, last + 1));
  } catch {
    return null;
  }
}

/**
 * Turns raw model output into a draft that only says what the notes say.
 * Any item whose quote cannot be found word for word in the notes is struck.
 * A due date survives only when it is a real date and its quote mentions time.
 */
export function verify(raw: any, notes: string, away: Away): Draft {
  const struck: Struck[] = [];
  const items: Item[] = [];
  const seen = new Set<string>();
  let datesDropped = 0;
  const lower = dayDiff(away.from, away.until) >= 0 ? -21 : 0;

  for (const r of Array.isArray(raw?.items) ? raw.items : []) {
    const title = clean(r?.title, 90) ?? "Untitled item";
    const kind = String(r?.kind ?? "").toLowerCase() as Kind;
    if (!KINDS.includes(kind)) {
      struck.push({ title, reason: "bad_kind" });
      continue;
    }
    const quoteRaw = typeof r?.quote === "string" ? r.quote : "";
    if (stripEdges(quoteRaw).length < 8) {
      struck.push({ title, reason: "quote_too_short" });
      continue;
    }
    const hit = locate(notes, quoteRaw);
    if (!hit) {
      struck.push({ title, reason: "quote_not_found" });
      continue;
    }
    const key = `${kind}:${hit.start}:${hit.end}:${String(r?.owner ?? "").toLowerCase()}:${String(r?.due ?? "")}`;
    if (seen.has(key)) {
      struck.push({ title, reason: "duplicate" });
      continue;
    }
    if (items.length >= MAX_ITEMS) {
      struck.push({ title, reason: "over_limit" });
      continue;
    }
    seen.add(key);

    let due: string | null = validDate(r?.due) ? r.due : null;
    if (due && (!quoteMentionsTime(hit.text) || dayDiff(away.from, due) < lower || dayDiff(away.until, due) > 60)) {
      due = null;
      datesDropped++;
    }
    let finalKind: Kind = kind;
    if (kind === "due" && !due) finalKind = "waiting";

    items.push({
      kind: finalKind,
      title,
      detail: clean(r?.detail, 240),
      owner: clean(r?.owner, 60),
      due,
      quote: hit.text,
      start: hit.start,
      end: hit.end,
    });
  }

  const questions: Question[] = [];
  for (const q of Array.isArray(raw?.questions) ? raw.questions : []) {
    const text = clean(q?.text, 200);
    if (!text) continue;
    const hit = typeof q?.quote === "string" && stripEdges(q.quote).length >= 8 ? locate(notes, q.quote) : null;
    if (!hit) {
      struck.push({ title: text, reason: "quote_not_found" });
      continue;
    }
    if (questions.length >= MAX_QUESTIONS) break;
    questions.push({ text, quote: hit.text, start: hit.start, end: hit.end });
  }

  const order: Record<Kind, number> = { due: 0, routine: 1, waiting: 2, careful: 3, decision: 4, contact: 5 };
  items.sort((a, b) => order[a.kind] - order[b.kind] || (a.due ?? "9999").localeCompare(b.due ?? "9999") || a.start - b.start);

  return {
    headline: clean(raw?.headline, 200) ?? "Here is what you are covering.",
    items,
    questions,
    struck,
    datesDropped,
  };
}

export function inputHash(notes: string, away: Away) {
  const norm = normalizeWithMap(notes).text;
  return createHash("sha256").update(`${DRAFT_VERSION}|${MODEL}|${away.from}|${away.until}|${norm}`).digest("hex").slice(0, 40);
}

function weekday(iso: string) {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
}

export function buildPrompt(notes: string, away: Away, people: { from?: string | null; cover?: string | null }) {
  const system = `You turn a person's messy pre-holiday notes into a handover for the colleague who covers their work while they are away.
Reply with JSON only, no prose, matching this shape:
{"headline": string, "items": [{"kind": "due"|"routine"|"waiting"|"decision"|"careful"|"contact", "title": string, "detail": string, "owner": string|null, "due": "YYYY-MM-DD"|null, "quote": string}], "questions": [{"text": string, "quote": string}]}

Rules:
1. "quote" must be copied character for character from the notes: a contiguous span of 6 to 25 words that proves the item. Never paraphrase a quote, never join two places, never add words. Items without an exact quote are deleted by the server.
2. kind "due": something with a deadline or a dated event. Put the date in "due" as YYYY-MM-DD, resolving words like "Friday" or "the 22nd" against the away dates below. Only set "due" when the quote itself mentions the time.
   kind "routine": something the cover must check or do every day or every week.
   kind "waiting": something blocked on another person or team; "owner" is who we are waiting on.
   kind "decision": something already decided that the cover must not reopen.
   kind "careful": something risky, fragile or not to be touched.
   kind "contact": a person to ask about a topic; "owner" is that person.
   If one line holds two dated actions (for example "goes live on Dec 24 and comes down on Dec 27"), make one item per date. If one line names two contacts, make one item per person.
3. "title" is a short imperative line for the cover, at most 9 words, naming the concrete thing (the system, client, channel or document), not a generic verb like "Monitor" alone. "detail" is one plain sentence on what to do and why, written to the cover as "you". Never invent names, numbers, links or dates that are not in the notes.
4. "questions": up to 4 gaps the person leaving must answer before logging off, such as a task with no owner, a deadline with no date, or a login only they have. Each needs a "quote" from the notes showing the gap.
5. "headline": one sentence, at most 22 words, addressed to the cover, naming the two or three things that matter most, with their dates when known. Never start with "Handover" or "This handover".
6. Up to 18 items. Skip small talk. Write in English even if the notes mix languages, but copy quotes in the original language.`;

  const user = `Person leaving: ${people.from || "not given"}
Person covering: ${people.cover || "not given"}
Away from ${weekday(away.from)} (${away.from}) and back on ${weekday(away.until)} (${away.until}).

NOTES START
${notes}
NOTES END`;
  return { system, user };
}

export type GatewayResult = { ok: true; text: string; model: string } | { ok: false; reason: string };

/** Calls Gemini through Netlify AI Gateway, which injects GEMINI_API_KEY and GOOGLE_GEMINI_BASE_URL. */
export async function callGateway(system: string, user: string): Promise<GatewayResult> {
  const key = process.env.GEMINI_API_KEY;
  const base = process.env.GOOGLE_GEMINI_BASE_URL;
  if (!key || !base) return { ok: false, reason: "gateway_missing" };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25_000);
  try {
    const res = await fetch(`${base.replace(/\/$/, "")}/v1beta/models/${MODEL}:generateContent`, {
      method: "POST",
      signal: controller.signal,
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: user }] }],
        generationConfig: { maxOutputTokens: 3000, temperature: 0.2, responseMimeType: "application/json" },
      }),
    });
    if (res.status === 429) return { ok: false, reason: "gateway_busy" };
    if (!res.ok) {
      console.error("gateway", res.status, (await res.text()).slice(0, 300));
      return { ok: false, reason: `gateway_${res.status}` };
    }
    const body: any = await res.json();
    const text = (body.candidates?.[0]?.content?.parts ?? [])
      .filter((p: any) => typeof p.text === "string" && !p.thought)
      .map((p: any) => p.text)
      .join("");
    if (!text.trim()) return { ok: false, reason: "gateway_empty" };
    return { ok: true, text, model: MODEL };
  } catch (err: any) {
    return { ok: false, reason: err?.name === "AbortError" ? "gateway_timeout" : "gateway_error" };
  } finally {
    clearTimeout(timer);
  }
}
