import type { Config } from "@netlify/functions";
import { json } from "../lib/http.mts";
import { featured } from "../lib/store.mts";

/** Live example handovers for the landing page, with their real tick counts. */
export default async () => {
  try {
    return json({ state: "ok", handovers: await featured() }, 200, { "cache-control": "public, max-age=60" });
  } catch (err) {
    console.error("featured failed", err);
    return json({ state: "unavailable", handovers: [] });
  }
};

export const config: Config = { path: "/api/featured", method: "GET" };
