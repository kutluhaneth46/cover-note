import type { Config, Context } from "@netlify/functions";
import { inputHash } from "../lib/draft.mts";
import { hashIp, json, newId, newKey, readBody, sha } from "../lib/http.mts";
import { parseInput } from "../lib/request.mts";
import { overLimit, readDraft, saveHandover } from "../lib/store.mts";
import { SAMPLES } from "../../public/assets/samples.js";

const sampleHashes = new Map(SAMPLES.map((s) => [inputHash(s.notes.trim(), { from: s.awayFrom, until: s.awayUntil }), s.id]));

/** Saves a verified draft as a share link. Only drafts the server itself verified can be saved. */
export default async (req: Request, context: Context) => {
  const parsed = parseInput(await readBody(req));
  if (!parsed.ok) return json({ state: parsed.state });
  const { notes, away, from, cover } = parsed.input;
  try {
    const hash = inputHash(notes, away);
    const hit = await readDraft(hash);
    if (!hit) return json({ state: "no_draft" });
    const limit = await overLimit(hashIp(context.ip), "share", 15, 60);
    if (limit.limited) return json({ state: "rate_limited", retryAfter: limit.retryAfter });
    const id = newId();
    const ownerKey = newKey();
    await saveHandover({ id, ownerHash: sha(ownerKey), from, cover, away, notes, draft: hit.draft, model: hit.model, sampleId: sampleHashes.get(hash) ?? null });
    return json({ state: "ok", id, ownerKey });
  } catch (err) {
    console.error("share failed", err);
    return json({ state: "unavailable", reason: "server_error" });
  }
};

export const config: Config = { path: "/api/handovers", method: "POST" };
