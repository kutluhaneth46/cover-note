-- One handover per share link. The id is random and is the only way to open it.
CREATE TABLE handovers (
  id             TEXT PRIMARY KEY,
  owner_hash     TEXT NOT NULL,
  from_label     TEXT,
  cover_label    TEXT,
  away_from      DATE NOT NULL,
  away_until     DATE NOT NULL,
  notes          TEXT NOT NULL,
  headline       TEXT,
  struck         JSONB NOT NULL DEFAULT '[]'::jsonb,
  model          TEXT,
  views          INTEGER NOT NULL DEFAULT 0,
  last_opened_at TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at     TIMESTAMPTZ NOT NULL
);

CREATE INDEX handovers_expires_idx ON handovers (expires_at);

-- Every item on a handover. Each one carries the exact words it was taken from.
CREATE TABLE handover_items (
  handover_id  TEXT NOT NULL REFERENCES handovers(id) ON DELETE CASCADE,
  idx          INTEGER NOT NULL,
  kind         TEXT NOT NULL,
  title        TEXT NOT NULL,
  detail       TEXT,
  owner        TEXT,
  due          DATE,
  quote        TEXT NOT NULL,
  quote_start  INTEGER NOT NULL,
  quote_end    INTEGER NOT NULL,
  is_question  BOOLEAN NOT NULL DEFAULT FALSE,
  done         BOOLEAN NOT NULL DEFAULT FALSE,
  done_at      TIMESTAMPTZ,
  PRIMARY KEY (handover_id, idx)
);

CREATE INDEX handover_items_due_idx ON handover_items (handover_id, due);

-- What the cover did and when, so the person coming back can read it.
CREATE TABLE handover_events (
  id           BIGSERIAL PRIMARY KEY,
  handover_id  TEXT NOT NULL REFERENCES handovers(id) ON DELETE CASCADE,
  idx          INTEGER NOT NULL,
  action       TEXT NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX handover_events_lookup_idx ON handover_events (handover_id, created_at DESC);

-- Drafts written by the model, keyed by a hash of the notes and dates,
-- so the same notes never cost a second model call.
CREATE TABLE draft_cache (
  input_hash  TEXT PRIMARY KEY,
  draft       JSONB NOT NULL,
  model       TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Per visitor limits. Addresses are stored only as salted SHA-256 hashes.
CREATE TABLE rate_events (
  id          BIGSERIAL PRIMARY KEY,
  ip_hash     TEXT NOT NULL,
  action      TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX rate_events_lookup_idx ON rate_events (ip_hash, action, created_at DESC);
CREATE INDEX rate_events_action_idx ON rate_events (action, created_at DESC);
