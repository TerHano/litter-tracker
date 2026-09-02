-- Health anomaly detection, notification preferences, and alert bookkeeping.
--
-- Three things live here:
--
--   1. Views that expose *metrics* -- medians, deviations, hours since. They
--      state no verdicts. Thresholds stay in the ingester so they are tunable
--      without a migration, and so there is one place to audit them.
--   2. notification_kinds / notification_settings: the catalog of alerts and
--      the user's toggles. The catalog is a table rather than three copies of
--      the same list in SQL, C#, and TypeScript.
--   3. health_alerts: what has fired, so an ongoing condition notifies once
--      instead of every evaluation.
--
-- Deliberately absent: drawer full, litter low, faults, robot offline. The
-- Whisker app already pushes all of those and a second copy is just noise.

-- ---------------------------------------------------------------------------
-- Visits
-- ---------------------------------------------------------------------------

-- One physical trip to the box can raise several CD events seconds apart (see
-- db/diagnostics/visits-audit.sql). Every signal here counts trips, not
-- sensor firings, so the collapse happens once, at the bottom.
CREATE VIEW health_visits AS
WITH cd AS (
    SELECT robot_id,
           occurred_at,
           occurred_at - lag(occurred_at)
               OVER (PARTITION BY robot_id ORDER BY occurred_at) AS gap
    FROM robot_events
    WHERE action_code = 'CD'
)
SELECT robot_id, occurred_at
FROM cd
WHERE gap IS NULL OR gap > interval '15 minutes';

-- The cluster check needs a different collapse. Fifteen minutes is right for
-- counting daily trips, but it erases the exact pattern that check exists to
-- find: a straining cat makes repeated short trips minutes apart, which the
-- coarse view folds into a single visit. Two minutes is long enough to absorb
-- the sensor re-firing as the cat shifts around and short enough to keep two
-- genuine trips separate.
--
-- The consequence is deliberate: this view over-counts by design, and only
-- the cluster rule reads it. Everything that counts visits reads the view
-- above.
CREATE VIEW health_visits_fine AS
WITH cd AS (
    SELECT robot_id,
           occurred_at,
           occurred_at - lag(occurred_at)
               OVER (PARTITION BY robot_id ORDER BY occurred_at) AS gap
    FROM robot_events
    WHERE action_code = 'CD'
)
SELECT robot_id, occurred_at
FROM cd
WHERE gap IS NULL OR gap > interval '2 minutes';

-- A dense day series per robot, in the robot's own timezone. Generated rather
-- than grouped, because a day with zero visits produces no rows to group and
-- zero is the single most important value any of these signals can see.
CREATE VIEW health_robot_days AS
WITH bounds AS (
    SELECT r.id AS robot_id,
           COALESCE(NULLIF(r.timezone, ''), 'UTC') AS tz
    FROM robots r
),
spans AS (
    SELECT b.robot_id,
           b.tz,
           (now() AT TIME ZONE b.tz)::date AS local_today,
           (SELECT min((e.occurred_at AT TIME ZONE b.tz)::date)
              FROM robot_events e
             WHERE e.robot_id = b.robot_id) AS first_day
    FROM bounds b
)
SELECT s.robot_id,
       s.tz,
       s.local_today,
       s.first_day,
       (s.local_today - s.first_day) + 1 AS history_days,
       d::date AS local_day
FROM spans s
-- 60 days covers the 28-day baseline, its 3-day exclusion gap, and slack.
CROSS JOIN LATERAL generate_series(
        greatest(s.first_day, s.local_today - 60)::timestamp,
        s.local_today::timestamp,
        interval '1 day') AS d
WHERE s.first_day IS NOT NULL;

CREATE VIEW health_visits_daily AS
SELECT d.robot_id,
       d.local_day,
       d.local_today,
       d.history_days,
       count(v.occurred_at)::int AS visits
FROM health_robot_days d
LEFT JOIN health_visits v
       ON v.robot_id = d.robot_id
      AND (v.occurred_at AT TIME ZONE d.tz)::date = d.local_day
GROUP BY 1, 2, 3, 4;

-- Median and MAD, not mean and stddev: one bad day inflates a standard
-- deviation enough to hide the next real one for a week. MAD does not move.
--
-- The window stops 4 days short of today so a slow multi-day deterioration
-- cannot quietly raise the baseline it is about to be compared against, and
-- so the 3 days under evaluation are never part of their own reference.
CREATE VIEW health_visit_baseline AS
WITH base AS (
    SELECT robot_id, visits, local_today, history_days
    FROM health_visits_daily
    WHERE local_day <= local_today - 4
      AND local_day >  local_today - 32
),
med AS (
    SELECT robot_id,
           max(history_days) AS history_days,
           count(*)::int AS baseline_days,
           percentile_cont(0.5) WITHIN GROUP (ORDER BY visits) AS median_visits
    FROM base
    GROUP BY robot_id
)
SELECT m.robot_id,
       m.history_days,
       m.baseline_days,
       m.median_visits,
       COALESCE((
           SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY abs(b.visits - m.median_visits))
           FROM base b WHERE b.robot_id = m.robot_id
       ), 0) AS mad_visits
FROM med m;

-- The three most recent *complete* local days. Today is excluded on purpose:
-- a half-finished day always looks like a collapse in visit frequency.
CREATE VIEW health_visit_recent AS
SELECT robot_id, local_day, visits
FROM health_visits_daily
WHERE local_day BETWEEN local_today - 3 AND local_today - 1;

CREATE VIEW health_last_visit AS
SELECT robot_id, max(occurred_at) AS last_visit_at
FROM health_visits
GROUP BY robot_id;

-- ---------------------------------------------------------------------------
-- Time in the box
-- ---------------------------------------------------------------------------

-- The LR4 starts its clean cycle a fixed, user-configured delay after the cat
-- steps off, so CD -> next cycle is time-in-box plus a constant. The constant
-- is unknown here and does not matter: every consumer compares this against
-- the same cat's own median, where it cancels out.
--
-- Long visits are the most specific signal available for straining.
CREATE VIEW health_visit_durations AS
SELECT v.robot_id,
       v.occurred_at AS visit_at,
       c.occurred_at - v.occurred_at AS box_time
FROM health_visits v
CROSS JOIN LATERAL (
    SELECT e.occurred_at
    FROM robot_events e
    WHERE e.robot_id = v.robot_id
      AND e.action_code IN ('CCP', 'CCC')
      AND e.occurred_at > v.occurred_at
    ORDER BY e.occurred_at
    LIMIT 1
) c
-- Beyond half an hour the pairing is a guess: an interrupted cycle, or a
-- visit whose cycle never ran. Dropped rather than counted as a huge visit.
WHERE c.occurred_at - v.occurred_at <= interval '30 minutes';

CREATE VIEW health_visit_duration_baseline AS
WITH base AS (
    SELECT robot_id, extract(epoch FROM box_time) AS secs
    FROM health_visit_durations
    WHERE visit_at <  now() - interval '2 days'
      AND visit_at >= now() - interval '32 days'
),
med AS (
    SELECT robot_id,
           count(*)::int AS samples,
           percentile_cont(0.5) WITHIN GROUP (ORDER BY secs) AS median_secs
    FROM base
    GROUP BY robot_id
)
SELECT m.robot_id,
       m.samples,
       m.median_secs,
       COALESCE((
           SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY abs(b.secs - m.median_secs))
           FROM base b WHERE b.robot_id = m.robot_id
       ), 0) AS mad_secs
FROM med m;

-- ---------------------------------------------------------------------------
-- Weight
-- ---------------------------------------------------------------------------

-- Median over a 7-day window against a non-overlapping 30-day one. Never
-- per-reading: the scale is noisy enough that a single reading crosses any
-- useful threshold regularly, which trains you to ignore the alert.
CREATE VIEW health_weight_trend AS
SELECT p.id AS pet_id,
       p.name AS pet_name,
       (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY w.weight)
          FROM pet_weight_readings w
         WHERE w.pet_id = p.id
           AND w.recorded_at >= now() - interval '7 days') AS recent_median,
       (SELECT count(*)::int
          FROM pet_weight_readings w
         WHERE w.pet_id = p.id
           AND w.recorded_at >= now() - interval '7 days') AS recent_readings,
       (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY w.weight)
          FROM pet_weight_readings w
         WHERE w.pet_id = p.id
           AND w.recorded_at <  now() - interval '7 days'
           AND w.recorded_at >= now() - interval '37 days') AS baseline_median,
       (SELECT count(*)::int
          FROM pet_weight_readings w
         WHERE w.pet_id = p.id
           AND w.recorded_at <  now() - interval '7 days'
           AND w.recorded_at >= now() - interval '37 days') AS baseline_readings,
       (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY w.weight)
          FROM pet_weight_readings w
         WHERE w.pet_id = p.id
           AND w.recorded_at >= now() - interval '14 days') AS fortnight_median
FROM pets p
WHERE p.is_active IS DISTINCT FROM false;

-- ---------------------------------------------------------------------------
-- Pipeline health
-- ---------------------------------------------------------------------------

-- Every cat signal below is an absence-of-evidence test, so all of them read
-- as "healthy" when the ingester is dead. This view is what the evaluator
-- gates on: no data means no alert, and one alert about the data.
CREATE VIEW health_pipeline AS
SELECT
    (SELECT max(finished_at) FROM sync_runs
      WHERE error IS NULL AND finished_at IS NOT NULL) AS last_success_at,
    (SELECT error FROM sync_runs
      WHERE error IS NOT NULL ORDER BY started_at DESC LIMIT 1) AS last_error,
    (SELECT max(observed_at) FROM robot_states) AS last_state_at;

CREATE VIEW health_robot_status AS
SELECT DISTINCT ON (s.robot_id)
       s.robot_id,
       r.name AS robot_name,
       s.observed_at,
       s.is_online
FROM robot_states s
JOIN robots r ON r.id = s.robot_id
ORDER BY s.robot_id, s.observed_at DESC;

-- ---------------------------------------------------------------------------
-- Preferences
-- ---------------------------------------------------------------------------

-- The catalog. In a table because the ingester, the API, and the settings UI
-- all need the same list, and three hand-maintained copies would drift.
CREATE TABLE notification_kinds (
    kind            text PRIMARY KEY,
    label           text NOT NULL,
    description     text NOT NULL,
    severity        text NOT NULL CHECK (severity IN ('info', 'warning', 'critical')),
    sort_order      integer NOT NULL,
    default_enabled boolean NOT NULL DEFAULT true
);

-- The only table the .NET API writes. Kept separate from the catalog so the
-- write grant is one table wide, and so a catalog change never clobbers a
-- choice the user has made.
CREATE TABLE notification_settings (
    kind       text PRIMARY KEY REFERENCES notification_kinds (kind) ON DELETE CASCADE,
    enabled    boolean NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- Master switch and quiet hours. Single row, enforced by the CHECK.
CREATE TABLE notification_config (
    id                integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    enabled           boolean NOT NULL DEFAULT true,
    quiet_hours_start integer CHECK (quiet_hours_start BETWEEN 0 AND 23),
    quiet_hours_end   integer CHECK (quiet_hours_end BETWEEN 0 AND 23),
    digest_hour       integer NOT NULL DEFAULT 8 CHECK (digest_hour BETWEEN 0 AND 23),
    updated_at        timestamptz NOT NULL DEFAULT now()
);
INSERT INTO notification_config (id) VALUES (1);

-- What the ingester actually reads: catalog plus override, already resolved.
CREATE VIEW notification_prefs AS
SELECT k.kind,
       k.label,
       k.description,
       k.severity,
       k.sort_order,
       k.default_enabled,
       COALESCE(s.enabled, k.default_enabled) AS enabled,
       s.updated_at AS overridden_at
FROM notification_kinds k
LEFT JOIN notification_settings s ON s.kind = k.kind;

INSERT INTO notification_kinds (kind, label, description, severity, sort_order, default_enabled) VALUES
    ('visit-cluster', 'Repeated visits in a short window',
     'Several trips to the box within an hour. In a male cat this is how urethral obstruction presents, and it is the one signal here that is genuinely time-critical. Works from day one -- it compares visits to each other, not to a baseline.',
     'critical', 10, true),
    ('no-visits', 'No visits for an unusually long time',
     'No trip to the box in the configured number of hours, with the robot online and the ingester healthy. A cat that stops producing urine entirely is an emergency.',
     'critical', 20, true),
    ('long-visits', 'Unusually long time in the box',
     'Repeated visits far longer than this cat''s own median. Suggests straining.',
     'critical', 30, true),
    ('visit-frequency-high', 'Visiting more often than usual',
     'Sustained increase against a 28-day baseline. Can indicate increased urine production -- diabetes, kidney disease, hyperthyroidism, or a urinary infection.',
     'warning', 40, true),
    ('visit-frequency-low', 'Visiting less often than usual',
     'Sustained decrease against a 28-day baseline. Can indicate constipation or early obstruction.',
     'warning', 50, true),
    ('weight-loss', 'Weight trending down',
     'Seven-day median down more than 5% from the 30-day baseline. A 5% loss is clinically significant in a cat.',
     'warning', 60, true),
    ('weight-loss-rapid', 'Rapid weight loss',
     'A drop past 10%, or more than 8% inside two weeks. Warrants veterinary investigation.',
     'critical', 70, true),
    ('ingest-stale', 'Tracking has stopped',
     'No successful sync with Whisker recently. Worth its own alert because every cat signal above silently reads as healthy when the data stops -- and because the Whisker app cannot tell you this one.',
     'warning', 80, true),
    ('daily-digest', 'Daily summary',
     'One message a day: visits, time in the box, weight, and anything being watched. This is what lets every alert above sit at a high threshold.',
     'info', 90, false);

-- ---------------------------------------------------------------------------
-- Alert bookkeeping
-- ---------------------------------------------------------------------------

-- Notify on transition, then stay quiet. A condition that persists for three
-- days should not produce three days of identical messages, and a condition
-- that resolves and returns should notify again -- which is why rows are
-- cleared rather than deleted.
CREATE TABLE health_alerts (
    id           bigserial PRIMARY KEY,
    kind         text NOT NULL REFERENCES notification_kinds (kind),
    subject_type text NOT NULL,           -- 'robot' | 'pet' | 'system'
    subject_id   text NOT NULL,
    severity     text NOT NULL,
    title        text NOT NULL,
    body         text NOT NULL,
    detail       jsonb,
    raised_at    timestamptz NOT NULL DEFAULT now(),
    notified_at  timestamptz,
    notify_count integer NOT NULL DEFAULT 0,
    notify_error text,
    cleared_at   timestamptz
);

-- At most one open alert per condition per subject. This is the constraint
-- that makes the whole thing idempotent: the evaluator can run every minute
-- and the INSERT simply loses.
CREATE UNIQUE INDEX health_alerts_open_idx
    ON health_alerts (kind, subject_type, subject_id)
    WHERE cleared_at IS NULL;

CREATE INDEX health_alerts_raised_idx ON health_alerts (raised_at DESC);
