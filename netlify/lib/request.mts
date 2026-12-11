import { checkAway, MAX_NOTES, MIN_NOTES, type Away } from "./draft.mts";
import { label } from "./http.mts";

export type DraftInput = { notes: string; away: Away; from: string | null; cover: string | null };

/** Validates what the composer sends. Returns the clean input or an honest error code. */
export function parseInput(body: any): { ok: true; input: DraftInput } | { ok: false; state: string } {
  if (!body || typeof body !== "object") return { ok: false, state: "bad_request" };
  const notes = typeof body.notes === "string" ? body.notes.replace(/\r\n?/g, "\n").replace(/\u0000/g, "").trim() : "";
  if (notes.length < MIN_NOTES) return { ok: false, state: "too_short" };
  if (notes.length > MAX_NOTES) return { ok: false, state: "too_long" };
  const away = { from: String(body.awayFrom ?? ""), until: String(body.awayUntil ?? "") };
  const bad = checkAway(away);
  if (bad) return { ok: false, state: bad };
  return { ok: true, input: { notes, away, from: label(body.fromLabel), cover: label(body.coverLabel) } };
}
