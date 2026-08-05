-- action_value was written from a Python float into an unconstrained numeric,
-- so Postgres stored the float's exact binary expansion: 12.87 landed as
-- 12.8700000000000001065814103640150278806686401367187500000, 49 decimal
-- places. Unbounded numeric accepts that happily; .NET's decimal caps at 28-29
-- significant digits, so every read of the column threw OverflowException.
--
-- Four decimal places is far more than any of these measurements carry
-- (pounds to 2dp, cycle counts and percentages are integers).

-- The precision mismatch also punched a hole in the dedupe: migration 003's
-- SQL backfill parsed "12.71" into a clean numeric, while the ingester's float
-- path wrote 12.8700000000000001... for the same reading. The unique
-- constraint saw two distinct values and kept both. Collapse those first --
-- rounding would otherwise make them equal and violate the constraint.
DELETE FROM robot_events a
      USING robot_events b
      WHERE a.id > b.id
        AND a.robot_id    = b.robot_id
        AND a.occurred_at = b.occurred_at
        AND a.action_code = b.action_code
        AND round(a.action_value, 4) IS NOT DISTINCT FROM round(b.action_value, 4);

UPDATE robot_events
   SET action_value = round(action_value, 4)
 WHERE action_value IS NOT NULL;

ALTER TABLE robot_events
    ALTER COLUMN action_value TYPE numeric(12, 4);
