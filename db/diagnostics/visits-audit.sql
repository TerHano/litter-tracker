-- Why does "visits today" not match what you observed?
--
-- Run against the live database:
--   docker compose exec db psql -U litter -d litter -f /dev/stdin < db/diagnostics/visits-audit.sql
-- or paste the blocks individually. Replace the timezone if yours differs.

\set tz 'America/New_York'

-- 1. Every CD event in the last 3 days, with the gap since the previous one.
--    If one physical visit produces several CD rows, they show up here as
--    events seconds or a couple of minutes apart.
SELECT
    occurred_at AT TIME ZONE :'tz'            AS local_time,
    occurred_at                                AS utc_time,
    (occurred_at AT TIME ZONE :'tz')::date     AS local_day,
    occurred_at - lag(occurred_at) OVER (ORDER BY occurred_at) AS gap_since_previous
FROM robot_events
WHERE action_code = 'CD'
  AND occurred_at >= now() - interval '3 days'
ORDER BY occurred_at;

-- 2. Same window, counted per local day. Compare against what you actually saw.
SELECT (occurred_at AT TIME ZONE :'tz')::date AS local_day, count(*) AS cd_events
FROM robot_events
WHERE action_code = 'CD'
  AND occurred_at >= now() - interval '7 days'
GROUP BY 1 ORDER BY 1 DESC;

-- 3. Does the day boundary explain it? If these two columns disagree, the
--    configured timezone is wrong for where you live.
SELECT
    (now() AT TIME ZONE :'tz')::date AS today_in_configured_tz,
    current_date                     AS today_in_utc,
    now()                            AS utc_now;

-- 4. Full event mix today -- shows whether CD is genuinely the one-per-visit
--    marker, or whether cycles/interruptions outnumber it.
SELECT action_code, count(*)
FROM robot_events
WHERE (occurred_at AT TIME ZONE :'tz')::date = (now() AT TIME ZONE :'tz')::date
GROUP BY 1 ORDER BY 2 DESC;

-- 5. What a de-duplicated count would give: CD events collapsed when they fall
--    within 15 minutes of the previous one (one trip to the box, however many
--    times the sensor fired).
WITH cd AS (
    SELECT occurred_at,
           occurred_at - lag(occurred_at) OVER (ORDER BY occurred_at) AS gap
    FROM robot_events
    WHERE action_code = 'CD' AND occurred_at >= now() - interval '7 days'
)
SELECT (occurred_at AT TIME ZONE :'tz')::date AS local_day,
       count(*) FILTER (WHERE gap IS NULL OR gap > interval '15 minutes') AS distinct_visits,
       count(*)                                                           AS raw_cd_events
FROM cd
GROUP BY 1 ORDER BY 1 DESC;
