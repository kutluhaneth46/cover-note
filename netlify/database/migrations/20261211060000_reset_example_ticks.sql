-- Example links are ticked only in each visitor's browser, so clear any ticks stored on them.
UPDATE handover_items SET done = FALSE, done_at = NULL
WHERE handover_id IN (SELECT id FROM handovers WHERE featured);
DELETE FROM handover_events WHERE handover_id IN (SELECT id FROM handovers WHERE featured);
