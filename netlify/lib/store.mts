import { getDatabase } from "@netlify/database";
import type { Away, Draft, Item, Question } from "./draft.mts";

let cached: ReturnType<typeof getDatabase> | null = null;
export function db() {
  if (!cached) cached = getDatabase();
  return cached;
}

const iso = (v: unknown) => (v == null ? null : new Date(v as string).toISOString());
const day = (v: unknown) => {
  if (v == null) return null;
  if (typeof v === "string") return v.slice(0, 10);
  const d = v as Date;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** Records the event and reports whether the visitor is over the limit for this window. */
export async function overLimit(ipHash: string, action: string, max: number, minutes: number) {
  const rows = await db().sql<{ n: number; oldest: Date | null }>`
    SELECT COUNT(*)::int AS n, MIN(created_at) AS oldest FROM rate_events
    WHERE ip_hash = ${ipHash} AND action = ${action}
      AND created_at > NOW() - make_interval(mins => ${minutes})`;
  const { n, oldest } = rows[0];
  if (n >= max) {
    const freeAt = oldest ? new Date(oldest).getTime() + minutes * 60_000 : Date.now() + minutes * 60_000;
    return { limited: true, retryAfter: Math.max(30, Math.ceil((freeAt - Date.now()) / 1000)) };
  }
  await db().sql`INSERT INTO rate_events (ip_hash, action) VALUES (${ipHash}, ${action})`;
  if (Math.random() < 0.02) {
    await db().sql`DELETE FROM rate_events WHERE created_at < NOW() - INTERVAL '2 days'`;
    await db().sql`DELETE FROM handovers WHERE expires_at < NOW()`;
  }
  return { limited: false, retryAfter: 0 };
}

export async function modelCallsToday() {
  const rows = await db().sql<{ n: number }>`
    SELECT COUNT(*)::int AS n FROM rate_events WHERE action = 'model' AND created_at > NOW() - INTERVAL '24 hours'`;
  return rows[0].n;
}

export async function noteModelCall(ipHash: string) {
  await db().sql`INSERT INTO rate_events (ip_hash, action) VALUES (${ipHash}, 'model')`;
}

export async function readDraft(hash: string): Promise<{ draft: Draft; model: string } | null> {
  const rows = await db().sql<{ draft: Draft; model: string }>`
    SELECT draft, model FROM draft_cache WHERE input_hash = ${hash} AND created_at > NOW() - INTERVAL '14 days'`;
  return rows[0] ?? null;
}

export async function writeDraft(hash: string, draft: Draft, model: string) {
  await db().sql`
    INSERT INTO draft_cache (input_hash, draft, model) VALUES (${hash}, ${JSON.stringify(draft)}::jsonb, ${model})
    ON CONFLICT (input_hash) DO UPDATE SET draft = EXCLUDED.draft, model = EXCLUDED.model, created_at = NOW()`;
}

export type NewHandover = {
  id: string;
  ownerHash: string;
  from: string | null;
  cover: string | null;
  away: Away;
  notes: string;
  draft: Draft;
  model: string;
  sampleId?: string | null;
};

export async function saveHandover(h: NewHandover) {
  const client = await db().pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO handovers (id, owner_hash, from_label, cover_label, away_from, away_until, notes, headline, struck, model, expires_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10, ($6::date + INTERVAL '45 days'))`,
      [h.id, h.ownerHash, h.from, h.cover, h.away.from, h.away.until, h.notes, h.draft.headline, JSON.stringify(h.draft.struck), h.model],
    );
    if (h.sampleId) {
      // The first link made from each sample becomes its live example. Later ones stay ordinary.
      await client.query(
        `UPDATE handovers SET sample_id = $2, featured = NOT EXISTS (SELECT 1 FROM handovers WHERE sample_id = $2 AND featured) WHERE id = $1`,
        [h.id, h.sampleId],
      );
    }
    const rows: [Item | Question, boolean][] = [
      ...h.draft.items.map((i) => [i, false] as [Item, boolean]),
      ...h.draft.questions.map((q) => [q, true] as [Question, boolean]),
    ];
    for (let n = 0; n < rows.length; n++) {
      const [r, isQ] = rows[n];
      const it = r as Item;
      await client.query(
        `INSERT INTO handover_items (handover_id, idx, kind, title, detail, owner, due, quote, quote_start, quote_end, is_question)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [h.id, n, isQ ? "question" : it.kind, isQ ? (r as Question).text : it.title, isQ ? null : it.detail, isQ ? null : it.owner,
         isQ ? null : it.due, r.quote, r.start, r.end, isQ],
      );
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function loadHandover(id: string, countView: boolean) {
  const heads = countView
    ? await db().sql<any>`
        UPDATE handovers SET views = views + 1, last_opened_at = NOW()
        WHERE id = ${id} AND expires_at > NOW()
        RETURNING id, from_label, cover_label, away_from::text AS away_from, away_until::text AS away_until, notes, headline, struck, model, views, created_at, expires_at`
    : await db().sql<any>`
        SELECT id, from_label, cover_label, away_from::text AS away_from, away_until::text AS away_until, notes, headline, struck, model, views, created_at, expires_at
        FROM handovers WHERE id = ${id} AND expires_at > NOW()`;
  const h = heads[0];
  if (!h) return null;
  const items = await db().sql<any>`
    SELECT idx, kind, title, detail, owner, due::text AS due, quote, quote_start, quote_end, is_question, done, done_at
    FROM handover_items WHERE handover_id = ${id} ORDER BY idx`;
  const events = await db().sql<any>`
    SELECT e.idx, e.action, e.created_at, i.title FROM handover_events e
    JOIN handover_items i ON i.handover_id = e.handover_id AND i.idx = e.idx
    WHERE e.handover_id = ${id} ORDER BY e.created_at DESC LIMIT 40`;
  const progress = await db().sql<{ total: number; done: number; due_open: number }>`
    SELECT COUNT(*)::int AS total,
           COUNT(*) FILTER (WHERE done)::int AS done,
           COUNT(*) FILTER (WHERE NOT done AND due IS NOT NULL)::int AS due_open
    FROM handover_items WHERE handover_id = ${id} AND NOT is_question`;
  return {
    id: h.id,
    from: h.from_label,
    cover: h.cover_label,
    away: { from: day(h.away_from)!, until: day(h.away_until)! },
    notes: h.notes,
    headline: h.headline,
    struck: h.struck ?? [],
    model: h.model,
    views: h.views,
    createdAt: iso(h.created_at),
    expiresAt: iso(h.expires_at),
    progress: progress[0],
    items: items.map((r: any) => ({
      idx: r.idx,
      kind: r.kind,
      title: r.title,
      detail: r.detail,
      owner: r.owner,
      due: day(r.due),
      quote: r.quote,
      start: r.quote_start,
      end: r.quote_end,
      isQuestion: r.is_question,
      done: r.done,
      doneAt: iso(r.done_at),
    })),
    events: events.map((e: any) => ({ idx: e.idx, action: e.action, at: iso(e.created_at), title: e.title })),
  };
}

export async function setDone(id: string, idx: number, done: boolean) {
  const rows = await db().sql<{ done: boolean; done_at: Date | null }>`
    UPDATE handover_items SET done = ${done}, done_at = CASE WHEN ${done} THEN NOW() ELSE NULL END
    WHERE handover_id = ${id} AND idx = ${idx} AND done <> ${done}
      AND EXISTS (SELECT 1 FROM handovers WHERE id = ${id} AND expires_at > NOW())
    RETURNING done, done_at`;
  if (rows[0]) {
    await db().sql`INSERT INTO handover_events (handover_id, idx, action) VALUES (${id}, ${idx}, ${done ? "done" : "reopened"})`;
    return { changed: true, done: rows[0].done, doneAt: iso(rows[0].done_at) };
  }
  const now = await db().sql<{ done: boolean; done_at: Date | null }>`
    SELECT done, done_at FROM handover_items WHERE handover_id = ${id} AND idx = ${idx}`;
  if (!now[0]) return null;
  return { changed: false, done: now[0].done, doneAt: iso(now[0].done_at) };
}

export async function deleteHandover(id: string, ownerHash: string) {
  const rows = await db().sql`DELETE FROM handovers WHERE id = ${id} AND owner_hash = ${ownerHash} RETURNING id`;
  return rows.length > 0;
}

export async function featured() {
  const rows = await db().sql<any>`
    SELECT h.id, h.from_label, h.cover_label, h.away_from::text AS away_from, h.away_until::text AS away_until,
           COUNT(i.*) FILTER (WHERE NOT i.is_question)::int AS total,
           COUNT(i.*) FILTER (WHERE i.done AND NOT i.is_question)::int AS done
    FROM handovers h JOIN handover_items i ON i.handover_id = h.id
    WHERE h.featured AND h.expires_at > NOW()
    GROUP BY h.id ORDER BY h.created_at LIMIT 3`;
  return rows.map((r: any) => ({ id: r.id, from: r.from_label, cover: r.cover_label, away: { from: r.away_from, until: r.away_until }, total: r.total, done: r.done }));
}
