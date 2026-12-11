import type { Config, Context } from "@netlify/functions";
import { cleanId, hashIp, json, readBody, sha } from "../lib/http.mts";
import { deleteHandover, loadHandover, overLimit, setDone } from "../lib/store.mts";

export default async (req: Request, context: Context) => {
  const id = cleanId(context.params.id);
  if (!id) return json({ state: "missing" });
  try {
    if (req.method === "GET") {
      const view = new URL(req.url).searchParams.get("view") === "1";
      const h = await loadHandover(id, view);
      return h ? json({ state: "ok", handover: h }) : json({ state: "missing" });
    }

    if (req.method === "DELETE") {
      const key = req.headers.get("x-owner-key") || "";
      if (key.length < 20) return json({ state: "forbidden" });
      return json({ state: (await deleteHandover(id, sha(key))) ? "deleted" : "forbidden" });
    }

    const body = await readBody(req, 500);
    const idx = Number(body?.idx);
    if (!Number.isInteger(idx) || idx < 0 || idx > 100 || typeof body?.done !== "boolean") return json({ state: "bad_request" });
    const limit = await overLimit(hashIp(context.ip), "tick", 240, 60);
    if (limit.limited) return json({ state: "rate_limited", retryAfter: limit.retryAfter });
    // Example links are shared by everyone, so their ticks are kept in each visitor's own browser instead.
    const cur = await loadHandover(id, false);
    if (!cur) return json({ state: "missing" });
    if (cur.featured) return json({ state: "example" });
    const r = await setDone(id, idx, body.done);
    return r ? json({ state: "ok", ...r }) : json({ state: "missing" });
  } catch (err) {
    console.error("handover failed", err);
    return json({ state: "unavailable", reason: "server_error" });
  }
};

export const config: Config = { path: "/api/handovers/:id", method: ["GET", "POST", "DELETE"] };
