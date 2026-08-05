-- action_code was storing pylitterbot's full display string for any activity
-- that isn't a LitterBoxStatus enum, so the value ended up baked into the code:
-- "Clean Cycles: 101", "Pet Weight Recorded: 12.87 lbs", "Litter Dispensed: 92".
-- Every cycle minted a brand-new "code", giving an indexed column unbounded
-- cardinality and making ?action= filtering useless for those rows.
--
-- Split the measurement out. action_code returns to a small vocabulary;
-- action_text keeps the original string, so nothing is lost.

ALTER TABLE robot_events
    ADD COLUMN action_value numeric,
    ADD COLUMN action_unit  text;

-- All SET expressions see the pre-UPDATE row, so action_code can be rewritten
-- in the same statement that reads it.
UPDATE robot_events
   SET action_value = NULLIF(
           substring(action_code FROM ':\s*(-?\d+(?:\.\d+)?)'), '')::numeric,
       action_unit = NULLIF(trim(
           substring(action_code FROM ':\s*-?\d+(?:\.\d+)?\s*([A-Za-z%]+)')), ''),
       action_code = trim(split_part(action_code, ':', 1))
 WHERE action_code LIKE '%:%';

-- The dedupe key has to widen with the split: two readings a second apart now
-- share a code and would otherwise collapse into one. NULLS NOT DISTINCT keeps
-- it working for value-less events like CD, where action_value is null on
-- every row and the default NULL-is-unique rule would defeat the constraint
-- entirely.
ALTER TABLE robot_events
    DROP CONSTRAINT robot_events_unique;

ALTER TABLE robot_events
    ADD CONSTRAINT robot_events_unique
    UNIQUE NULLS NOT DISTINCT (robot_id, occurred_at, action_code, action_value);
