-- The first cover link made from each built in sample becomes a live example on the landing page.
ALTER TABLE handovers ADD COLUMN sample_id TEXT;
ALTER TABLE handovers ADD COLUMN featured BOOLEAN NOT NULL DEFAULT FALSE;
CREATE UNIQUE INDEX handovers_featured_sample_idx ON handovers (sample_id) WHERE featured;
