-- observed_at was populated from pylitterbot's `last_seen`, which on a real
-- LR4 turned out to be frozen (one account showed the same value for weeks).
-- Ordering "current state" by it therefore returned a stale row.
--
-- observed_at now means "when the ingester observed this state" -- a value we
-- control and that always moves forward. The unit's own self-reported value is
-- kept separately, since it is still worth recording; it just cannot be
-- trusted as an ordering key.

ALTER TABLE robot_states
    ADD COLUMN unit_last_seen timestamptz;

-- Existing rows carry the robot-reported value in observed_at. Move it to the
-- new column, and fall back to the write time so ordering is sane immediately.
UPDATE robot_states
   SET unit_last_seen = observed_at,
       observed_at    = recorded_at;

-- The companion fix for the write race lives in the ingester, not here: the
-- "is this different from the previous row?" test spans a SELECT and an
-- INSERT, which no unique constraint can express (each writer stamps its own
-- observed_at, so the rows are never byte-identical). store.py now takes a
-- per-robot advisory lock for the duration of that check.
