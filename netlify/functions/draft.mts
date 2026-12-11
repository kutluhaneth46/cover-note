import type { Config, Context } from "@netlify/functions";
import { buildPrompt, callGateway, inputHash, parseJson, verify } from "../lib/draft.mts";
import { hashIp, json, readBody } from "../lib/http.mts";
import { parseInput } from "../lib/request.mts";
import { modelCallsToday, noteModelCall, overLimit, readDraft, writeDraft } from "../lib/store.mts";

const DRAFTS_PER_HOUR = 6;
// Hard cap on model calls per day across all visitors, to keep the free credit budget safe.
const DRAFTS_PER_DAY = Number(process.env.COVER_DAILY_DRAFTS || 120);

export default async (req: Request, context: Context) => {
  const parsed = parseInput(await readBody(req));
  if (!parsed.ok) return json({ state: parsed.state });
  const { notes, away, from, cover } = parsed.input;
  const hash = inputHash(notes, away);

  try {
    const hit = await readDraft(hash);
    if (hit) return json({ state: "ok", cached: true, model: hit.model, draft: hit.draft });

    if ((await modelCallsToday()) >= DRAFTS_PER_DAY) return json({ state: "unavailable", reason: "daily_limit" });
    const ip = hashIp(context.ip);
    const limit = await overLimit(ip, "draft", DRAFTS_PER_HOUR, 60);
    if (limit.limited) return json({ state: "rate_limited", retryAfter: limit.retryAfter });

    const { system, user } = buildPrompt(notes, away, { from, cover });
    await noteModelCall(ip);
    const out = await callGateway(system, user);
    if (!out.ok) return json({ state: "unavailable", reason: out.reason });
    const raw = parseJson(out.text);
    if (!raw) return json({ state: "unavailable", reason: "unreadable_reply" });

    const draft = verify(raw, notes, away);
    if (draft.items.length === 0) return json({ state: "empty", struck: draft.struck.length });
    await writeDraft(hash, draft, out.model);
    return json({ state: "ok", cached: false, model: out.model, draft });
  } catch (err) {
    console.error("draft failed", err);
    return json({ state: "unavailable", reason: "server_error" });
  }
};

export const config: Config = { path: "/api/draft", method: "POST" };
