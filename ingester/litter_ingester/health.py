"""Cat health anomaly evaluation and notification dispatch.

Runs on its own timer, independent of the Whisker session, because the most
important thing it does is notice that the Whisker session has stopped
working. It reads the views from migration 005 and writes health_alerts.

Three rules shape everything here:

  * Compare the cat against itself, never against a fixed number. Baselines
    are median and MAD over 28 days, excluding the days under evaluation.
  * Require persistence. Frequency signals need 2 of the last 3 complete days
    outside the band; cats have odd days.
  * Refuse to guess. Below HEALTH_MIN_HISTORY_DAYS of history, baselined
    signals do not fire at all -- a fresh install would otherwise alert on
    everything for its first fortnight.

Notification happens on transition. An open alert re-notifies only if it is
critical and the cooldown has elapsed; warnings speak once per episode and go
quiet until the condition clears.
"""

from __future__ import annotations

import asyncio
import json
import logging
from dataclasses import dataclass, field
from decimal import Decimal
from typing import Any

import asyncpg

from .config import Config
from .notify import Message, NotifyError, Notifier

_LOGGER = logging.getLogger(__name__)

# Every signal below is an absence-of-evidence test, so all of them read as
# "fine" when the pipeline is dead. Nothing about the cat is evaluated unless
# the data is current.
_CAT_KINDS = (
    "visit-cluster",
    "no-visits",
    "long-visits",
    "visit-frequency-high",
    "visit-frequency-low",
    "weight-loss",
    "weight-loss-rapid",
)


@dataclass(frozen=True)
class Alert:
    kind: str
    subject_type: str
    subject_id: str
    severity: str
    title: str
    body: str
    detail: dict[str, Any] = field(default_factory=dict)

    @property
    def key(self) -> str:
        return f"{self.kind}:{self.subject_type}:{self.subject_id}"


# Points below the drawer threshold an open alert must fall before it clears.
# See _check_drawer.
_DRAWER_HYSTERESIS = 10


def _json(payload: dict[str, Any]) -> str:
    """numeric columns arrive as Decimal, which json.dumps refuses. Floats are
    right for a detail blob nothing does arithmetic on."""
    return json.dumps(
        payload, default=lambda v: float(v) if isinstance(v, Decimal) else str(v)
    )


def _plural(n: float, word: str) -> str:
    return f"{n:g} {word}" + ("" if n == 1 else "s")


def _minutes(seconds: float) -> str:
    return f"{seconds / 60:.0f} min"


class HealthMonitor:
    def __init__(self, pool: asyncpg.Pool, config: Config, notifier: Notifier) -> None:
        self._pool = pool
        self._config = config
        self._notifier = notifier

    async def run(self) -> None:
        while True:
            try:
                await self.evaluate_once()
            except asyncio.CancelledError:
                raise
            except Exception:  # noqa: BLE001 - a bad evaluation must not end the loop
                _LOGGER.exception("health evaluation failed")
            await asyncio.sleep(self._config.health_interval_seconds)

    # --- one pass ---------------------------------------------------------

    async def evaluate_once(self) -> None:
        async with self._pool.acquire() as conn:
            config = await conn.fetchrow(
                "SELECT enabled, quiet_hours_start, quiet_hours_end, digest_hour, "
                "drawer_alert_percent FROM notification_config WHERE id = 1"
            )
            if config is None or not config["enabled"]:
                return

            prefs = {
                row["kind"]: row["enabled"]
                for row in await conn.fetch("SELECT kind, enabled FROM notification_prefs")
            }

            alerts, evaluated = await self._collect(conn, prefs, config)

            fired = [a.key for a in alerts]
            for alert in alerts:
                await self._record(conn, alert)
            await self._clear_stale(conn, evaluated, fired)

            await self._dispatch(conn, config)
            await self._maybe_digest(conn, config, prefs)

    async def _collect(
        self, conn: asyncpg.Connection, prefs: dict[str, bool], config: asyncpg.Record
    ) -> tuple[list[Alert], list[str]]:
        """Returns the firing alerts, and the kinds that were actually checked.

        The second list matters: only a kind that ran can have its stale
        alerts cleared. A disabled or skipped check must leave whatever it
        raised earlier exactly where it is.
        """
        alerts: list[Alert] = []
        evaluated: list[str] = []

        pipeline_ok = await self._check_pipeline(conn, prefs, alerts, evaluated)
        if not pipeline_ok:
            _LOGGER.info("pipeline stale; skipping cat health signals this pass")
            return alerts, evaluated

        robots = await conn.fetch(
            """
            SELECT r.id,
                   COALESCE(NULLIF(r.name, ''), 'Litter-Robot') AS name,
                   st.is_online,
                   lv.last_visit_at,
                   extract(epoch FROM (now() - lv.last_visit_at)) / 3600.0 AS hours_since
            FROM robots r
            LEFT JOIN health_robot_status st ON st.robot_id = r.id
            LEFT JOIN health_last_visit   lv ON lv.robot_id = r.id
            """
        )

        await self._check_cluster(conn, prefs, robots, alerts, evaluated)
        await self._check_no_visits(prefs, robots, alerts, evaluated)
        await self._check_duration(conn, prefs, robots, alerts, evaluated)
        await self._check_frequency(conn, prefs, robots, alerts, evaluated)
        await self._check_weight(conn, prefs, alerts, evaluated)
        await self._check_drawer(
            conn, prefs, int(config["drawer_alert_percent"]), alerts, evaluated
        )
        return alerts, evaluated

    # --- signals ----------------------------------------------------------

    async def _check_pipeline(
        self,
        conn: asyncpg.Connection,
        prefs: dict[str, bool],
        alerts: list[Alert],
        evaluated: list[str],
    ) -> bool:
        row = await conn.fetchrow(
            """
            SELECT last_success_at, last_error,
                   extract(epoch FROM (now() - last_success_at)) / 60.0 AS minutes_since
            FROM health_pipeline
            """
        )
        limit = self._config.stale_ingest_minutes
        minutes = row["minutes_since"] if row else None
        stale = minutes is None or minutes > limit

        if prefs.get("ingest-stale", True):
            evaluated.append("ingest-stale")
            if stale:
                when = (
                    "never" if minutes is None else f"{minutes / 60:.1f} hours ago"
                )
                body = (
                    f"Last successful sync with Whisker: {when}. Every health signal "
                    "here reads as normal when the data stops arriving, so nothing "
                    "about the cat is being watched until this clears."
                )
                if row and row["last_error"]:
                    body += f"\n\nLast error: {row['last_error']}"
                alerts.append(
                    Alert(
                        kind="ingest-stale",
                        subject_type="system",
                        subject_id="ingester",
                        severity="warning",
                        title="Litter tracking has stopped",
                        body=body,
                        detail={"minutes_since_success": minutes},
                    )
                )
        return not stale

    async def _check_cluster(
        self,
        conn: asyncpg.Connection,
        prefs: dict[str, bool],
        robots: list[asyncpg.Record],
        alerts: list[Alert],
        evaluated: list[str],
    ) -> None:
        """Repeated trips inside one window -- the obstruction pattern.

        Needs no baseline: it compares visits to each other, so it works on
        the day the ingester is first started.

        Reads health_visits_fine rather than health_visits. The 15-minute
        collapse used everywhere else would merge the repeated short trips
        this is looking for into a single visit, and the check could never
        fire at all.
        """
        if not prefs.get("visit-cluster", True):
            return
        evaluated.append("visit-cluster")

        rows = await conn.fetch(
            """
            WITH v AS (
                SELECT robot_id, occurred_at,
                       lag(occurred_at, $1) OVER (
                           PARTITION BY robot_id ORDER BY occurred_at) AS window_start
                FROM health_visits_fine
                WHERE occurred_at >= now() - interval '24 hours'
            )
            SELECT DISTINCT ON (robot_id)
                   robot_id, occurred_at AS window_end, window_start
            FROM v
            WHERE window_start IS NOT NULL
              AND occurred_at - window_start <= make_interval(mins => $2)
            ORDER BY robot_id, occurred_at DESC
            """,
            self._config.cluster_visits - 1,
            self._config.cluster_window_minutes,
        )
        names = {r["id"]: r["name"] for r in robots}
        for row in rows:
            span = (row["window_end"] - row["window_start"]).total_seconds() / 60
            alerts.append(
                Alert(
                    kind="visit-cluster",
                    subject_type="robot",
                    subject_id=row["robot_id"],
                    severity="critical",
                    title="Repeated trips to the box",
                    body=(
                        f"{self._config.cluster_visits} visits within {span:.0f} minutes "
                        f"on {names.get(row['robot_id'], 'the robot')}. Repeated "
                        "unproductive trips can mean a urinary blockage -- an "
                        "emergency in a male cat. Go and look: if they are straining, "
                        "crying, or producing little or nothing, call a vet today."
                    ),
                    detail={"window_minutes": round(span, 1)},
                )
            )

    async def _check_no_visits(
        self,
        prefs: dict[str, bool],
        robots: list[asyncpg.Record],
        alerts: list[Alert],
        evaluated: list[str],
    ) -> None:
        if not prefs.get("no-visits", True):
            return
        evaluated.append("no-visits")

        for robot in robots:
            # An offline robot explains the silence perfectly well, and the
            # Whisker app has already said so.
            if robot["is_online"] is False or robot["hours_since"] is None:
                continue
            hours = float(robot["hours_since"])
            if hours < self._config.no_visit_hours:
                continue
            alerts.append(
                Alert(
                    kind="no-visits",
                    subject_type="robot",
                    subject_id=robot["id"],
                    severity="critical",
                    title="No litter box visits",
                    body=(
                        f"No trip to the box in {hours:.0f} hours, and {robot['name']} "
                        "is online and reporting. A cat that stops urinating entirely "
                        "is an emergency. Worth checking on them now."
                    ),
                    detail={"hours_since_visit": round(hours, 1)},
                )
            )

    async def _check_duration(
        self,
        conn: asyncpg.Connection,
        prefs: dict[str, bool],
        robots: list[asyncpg.Record],
        alerts: list[Alert],
        evaluated: list[str],
    ) -> None:
        if not prefs.get("long-visits", True):
            return

        rows = await conn.fetch(
            """
            SELECT b.robot_id, b.median_secs, b.mad_secs, b.samples,
                   -- greatest(): a MAD of zero (a very regular cat) would
                   -- otherwise make the median itself the threshold and flag
                   -- half of all visits.
                   b.median_secs + greatest(b.mad_secs * $1, 60) AS threshold_secs,
                   (SELECT count(*) FROM health_visit_durations d
                     WHERE d.robot_id = b.robot_id
                       AND d.visit_at >= now() - interval '24 hours'
                       AND extract(epoch FROM d.box_time)
                           > b.median_secs + greatest(b.mad_secs * $1, 60)) AS long_visits,
                   (SELECT max(extract(epoch FROM d.box_time)) FROM health_visit_durations d
                     WHERE d.robot_id = b.robot_id
                       AND d.visit_at >= now() - interval '24 hours') AS longest_secs
            FROM health_visit_duration_baseline b
            WHERE b.samples >= 20
            """,
            self._config.duration_mad_multiple,
        )
        if not rows:
            return
        evaluated.append("long-visits")

        names = {r["id"]: r["name"] for r in robots}
        for row in rows:
            if row["long_visits"] < self._config.duration_min_visits:
                continue
            alerts.append(
                Alert(
                    kind="long-visits",
                    subject_type="robot",
                    subject_id=row["robot_id"],
                    severity="critical",
                    title="Unusually long time in the box",
                    body=(
                        f"{row['long_visits']} visits today ran past "
                        f"{_minutes(row['threshold_secs'])}, against a usual "
                        f"{_minutes(row['median_secs'])} on "
                        f"{names.get(row['robot_id'], 'the robot')}. The longest was "
                        f"{_minutes(row['longest_secs'] or 0)}. Prolonged visits usually "
                        "mean straining -- worth watching them use the box, and calling "
                        "a vet if little is coming out."
                    ),
                    detail={
                        "long_visits": row["long_visits"],
                        "median_secs": row["median_secs"],
                        "threshold_secs": row["threshold_secs"],
                    },
                )
            )

    async def _check_frequency(
        self,
        conn: asyncpg.Connection,
        prefs: dict[str, bool],
        robots: list[asyncpg.Record],
        alerts: list[Alert],
        evaluated: list[str],
    ) -> None:
        want_high = prefs.get("visit-frequency-high", True)
        want_low = prefs.get("visit-frequency-low", True)
        if not (want_high or want_low):
            return

        rows = await conn.fetch(
            """
            SELECT b.robot_id, b.median_visits, b.mad_visits,
                   b.baseline_days, b.history_days,
                   array_agg(r.visits ORDER BY r.local_day) AS recent
            FROM health_visit_baseline b
            JOIN health_visit_recent r ON r.robot_id = b.robot_id
            GROUP BY 1, 2, 3, 4, 5
            """
        )
        names = {r["id"]: r["name"] for r in robots}
        checked = False

        for row in rows:
            if (row["history_days"] or 0) < self._config.health_min_history_days:
                continue
            if row["baseline_days"] < self._config.health_min_history_days:
                continue
            checked = True

            median = float(row["median_visits"])
            # The absolute floor stops a cat whose MAD is 0.5 from alerting on
            # 4 visits against a median of 3.
            band = max(
                float(row["mad_visits"]) * self._config.frequency_mad_multiple,
                self._config.frequency_min_delta,
            )
            recent = [int(v) for v in row["recent"]]
            high = [v for v in recent if v > median + band]
            low = [v for v in recent if v < median - band]
            name = names.get(row["robot_id"], "the robot")
            average = sum(recent) / len(recent) if recent else 0

            # 2 of the last 3 complete days: one strange day is just a day.
            if want_high and len(high) >= 2:
                alerts.append(
                    Alert(
                        kind="visit-frequency-high",
                        subject_type="robot",
                        subject_id=row["robot_id"],
                        severity="warning",
                        title="Using the box more than usual",
                        body=(
                            f"{average:.1f} visits a day over the last 3 days on {name}, "
                            f"against a usual {median:g}. A sustained increase can mean "
                            "more urine is being produced -- diabetes, kidney disease, "
                            "hyperthyroidism -- or a urinary infection. Worth mentioning "
                            "at the next vet visit, sooner if anything else seems off."
                        ),
                        detail={"recent": recent, "median": median, "band": band},
                    )
                )
            if want_low and len(low) >= 2:
                alerts.append(
                    Alert(
                        kind="visit-frequency-low",
                        subject_type="robot",
                        subject_id=row["robot_id"],
                        severity="warning",
                        title="Using the box less than usual",
                        body=(
                            f"{average:.1f} visits a day over the last 3 days on {name}, "
                            f"against a usual {median:g}. A sustained drop can mean "
                            "constipation, or an early blockage. Check the box is being "
                            "used and that what comes out looks normal."
                        ),
                        detail={"recent": recent, "median": median, "band": band},
                    )
                )

        if checked:
            if want_high:
                evaluated.append("visit-frequency-high")
            if want_low:
                evaluated.append("visit-frequency-low")

    async def _check_weight(
        self,
        conn: asyncpg.Connection,
        prefs: dict[str, bool],
        alerts: list[Alert],
        evaluated: list[str],
    ) -> None:
        want_warn = prefs.get("weight-loss", True)
        want_rapid = prefs.get("weight-loss-rapid", True)
        if not (want_warn or want_rapid):
            return

        rows = await conn.fetch(
            """
            SELECT pet_id, pet_name, recent_median, baseline_median,
                   fortnight_median, recent_readings, baseline_readings
            FROM health_weight_trend
            WHERE recent_readings >= 5 AND baseline_readings >= 10
              AND recent_median IS NOT NULL AND baseline_median > 0
            """
        )
        if not rows:
            return
        if want_warn:
            evaluated.append("weight-loss")
        if want_rapid:
            evaluated.append("weight-loss-rapid")

        cfg = self._config
        for row in rows:
            recent = float(row["recent_median"])
            baseline = float(row["baseline_median"])
            change = (recent - baseline) / baseline * 100.0
            name = row["pet_name"] or "Your cat"
            fortnight = (
                (float(row["fortnight_median"]) - baseline) / baseline * 100.0
                if row["fortnight_median"]
                else 0.0
            )

            rapid = change <= -cfg.weight_critical_percent or (
                fortnight <= -cfg.weight_rapid_percent
            )
            if want_rapid and rapid:
                alerts.append(
                    Alert(
                        kind="weight-loss-rapid",
                        subject_type="pet",
                        subject_id=row["pet_id"],
                        severity="critical",
                        title=f"{name} is losing weight quickly",
                        body=(
                            f"7-day median {recent:.2f} lb, down {abs(change):.1f}% from a "
                            f"30-day baseline of {baseline:.2f} lb. A drop this size is "
                            "worth a vet appointment rather than a wait-and-see."
                        ),
                        detail={"recent": recent, "baseline": baseline, "percent": change},
                    )
                )
            elif want_warn and change <= -cfg.weight_warn_percent:
                alerts.append(
                    Alert(
                        kind="weight-loss",
                        subject_type="pet",
                        subject_id=row["pet_id"],
                        severity="warning",
                        title=f"{name}'s weight is trending down",
                        body=(
                            f"7-day median {recent:.2f} lb, down {abs(change):.1f}% from a "
                            f"30-day baseline of {baseline:.2f} lb. A 5% loss is "
                            "clinically significant in a cat and worth raising with a vet."
                        ),
                        detail={"recent": recent, "baseline": baseline, "percent": change},
                    )
                )

    # --- persistence and dispatch ----------------------------------------

    async def _check_drawer(
        self,
        conn: asyncpg.Connection,
        prefs: dict[str, bool],
        threshold: int,
        alerts: list[Alert],
        evaluated: list[str],
    ) -> None:
        """The waste drawer at or past the user's chosen level.

        Not a cat signal and not baselined -- a plain threshold the user set.
        It still sits behind the pipeline gate: a stale reading would either
        alert on a drawer emptied hours ago or clear one that is overflowing.
        """
        if not prefs.get("drawer-level", True):
            return
        evaluated.append("drawer-level")

        rows = await conn.fetch(
            """
            SELECT DISTINCT ON (s.robot_id)
                   s.robot_id,
                   COALESCE(NULLIF(r.name, ''), 'Litter-Robot') AS name,
                   s.waste_drawer_level AS level,
                   EXISTS (
                       SELECT 1 FROM health_alerts a
                       WHERE a.kind = 'drawer-level'
                         AND a.subject_type = 'robot'
                         AND a.subject_id = s.robot_id
                         AND a.cleared_at IS NULL
                   ) AS already_open
            FROM robot_states s
            JOIN robots r ON r.id = s.robot_id
            WHERE s.waste_drawer_level IS NOT NULL
            ORDER BY s.robot_id, s.observed_at DESC
            """
        )

        for row in rows:
            level = float(row["level"])
            # Hysteresis: once open, the alert holds until the level falls
            # well below the line. The drawer sensor wobbles a few points
            # between readings, and without this a drawer hovering at the
            # threshold would clear and re-notify on every wobble. Emptying
            # drops it to near zero, which is what actually resets it.
            line = threshold - _DRAWER_HYSTERESIS if row["already_open"] else threshold
            if level < line:
                continue
            alerts.append(
                Alert(
                    kind="drawer-level",
                    subject_type="robot",
                    subject_id=row["robot_id"],
                    severity="warning",
                    title="Waste drawer needs emptying",
                    body=(
                        f"{row['name']}'s waste drawer is at {level:.0f}%, past the "
                        f"{threshold}% you set. Worth emptying it soon."
                    ),
                    detail={"level": round(level), "threshold": threshold},
                )
            )

    async def _record(self, conn: asyncpg.Connection, alert: Alert) -> None:
        """Open the alert, or refresh the text of one already open.

        The partial unique index does the work: an ongoing condition collapses
        onto the same row every pass, so notify_at/notify_count stay put and
        nothing re-notifies just because the evaluator ran again.
        """
        await conn.execute(
            """
            INSERT INTO health_alerts (
                kind, subject_type, subject_id, severity, title, body, detail
            ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
            ON CONFLICT (kind, subject_type, subject_id) WHERE cleared_at IS NULL
            DO UPDATE SET title = EXCLUDED.title,
                          body   = EXCLUDED.body,
                          detail = EXCLUDED.detail
            """,
            alert.kind,
            alert.subject_type,
            alert.subject_id,
            alert.severity,
            alert.title,
            alert.body,
            _json(alert.detail),
        )

    async def _clear_stale(
        self, conn: asyncpg.Connection, evaluated: list[str], fired: list[str]
    ) -> None:
        """Close alerts whose condition no longer holds, so a recurrence
        notifies again instead of folding into the old episode."""
        if not evaluated:
            return
        await conn.execute(
            """
            UPDATE health_alerts SET cleared_at = now()
            WHERE cleared_at IS NULL
              AND kind = ANY($1::text[])
              AND (kind || ':' || subject_type || ':' || subject_id) <> ALL($2::text[])
            """,
            evaluated,
            fired,
        )

    async def _dispatch(self, conn: asyncpg.Connection, config: asyncpg.Record) -> None:
        """Send anything open and unsent.

        A failed send leaves notified_at null, so the next pass retries it --
        an ntfy outage delays an alert rather than losing it.
        """
        if not self._notifier.enabled:
            return

        quiet = await self._in_quiet_hours(conn, config)
        rows = await conn.fetch(
            """
            SELECT id, kind, severity, title, body
            FROM health_alerts
            WHERE cleared_at IS NULL
              AND (notified_at IS NULL
                   OR (severity = 'critical'
                       AND notified_at < now() - make_interval(hours => $1)))
            ORDER BY raised_at
            """,
            self._config.health_cooldown_hours,
        )

        for row in rows:
            # Quiet hours hold warnings; they go out at the end of the window
            # because notified_at is still null next pass. Critical alerts are
            # exactly the ones worth waking up for, so they ignore it.
            if quiet and row["severity"] != "critical":
                continue
            try:
                await self._notifier.send(
                    Message(
                        kind=row["kind"],
                        severity=row["severity"],
                        title=row["title"],
                        body=row["body"],
                    )
                )
            except NotifyError as exc:
                _LOGGER.error("could not notify for %s: %s", row["kind"], exc)
                await conn.execute(
                    "UPDATE health_alerts SET notify_error = $2 WHERE id = $1",
                    row["id"],
                    str(exc)[:500],
                )
                continue
            await conn.execute(
                """
                UPDATE health_alerts
                   SET notified_at  = now(),
                       notify_count = notify_count + 1,
                       notify_error = NULL
                 WHERE id = $1
                """,
                row["id"],
            )

    async def _in_quiet_hours(
        self, conn: asyncpg.Connection, config: asyncpg.Record
    ) -> bool:
        start, end = config["quiet_hours_start"], config["quiet_hours_end"]
        if start is None or end is None or start == end:
            return False
        hour = await self._local_hour(conn)
        if hour is None:
            return False
        # A window that wraps midnight (22 -> 7) is the normal case.
        return start <= hour < end if start < end else (hour >= start or hour < end)

    async def _local_hour(self, conn: asyncpg.Connection) -> int | None:
        value = await conn.fetchval(
            """
            SELECT extract(hour FROM now() AT TIME ZONE
                       COALESCE(NULLIF(min(timezone), ''), 'UTC'))::int
            FROM robots
            """
        )
        return None if value is None else int(value)

    # --- digest -----------------------------------------------------------

    async def _maybe_digest(
        self,
        conn: asyncpg.Connection,
        config: asyncpg.Record,
        prefs: dict[str, bool],
    ) -> None:
        """One summary a day, at the configured local hour.

        Sent outside the alert pipeline: it is a scheduled message, not a
        condition that opens and clears. The row is written already-cleared so
        it never occupies the open-alert slot, and its raised_at is what stops
        a second one going out the same day.
        """
        if not prefs.get("daily-digest", False) or not self._notifier.enabled:
            return
        hour = await self._local_hour(conn)
        if hour is None or hour != config["digest_hour"]:
            return

        already = await conn.fetchval(
            """
            SELECT 1 FROM health_alerts
            WHERE kind = 'daily-digest'
              AND raised_at > now() - interval '20 hours'
            LIMIT 1
            """
        )
        if already:
            return

        body = await self._digest_body(conn)
        try:
            await self._notifier.send(
                Message(
                    kind="daily-digest",
                    severity="info",
                    title="Daily litter box summary",
                    body=body,
                )
            )
        except NotifyError as exc:
            _LOGGER.error("could not send digest: %s", exc)
            return

        await conn.execute(
            """
            INSERT INTO health_alerts (
                kind, subject_type, subject_id, severity, title, body,
                notified_at, notify_count, cleared_at
            ) VALUES ('daily-digest', 'system', 'digest', 'info',
                      'Daily litter box summary', $1, now(), 1, now())
            """,
            body,
        )

    async def _digest_body(self, conn: asyncpg.Connection) -> str:
        lines: list[str] = []

        visits = await conn.fetch(
            """
            SELECT d.robot_id,
                   COALESCE(NULLIF(r.name, ''), 'Litter-Robot') AS name,
                   d.visits,
                   b.median_visits
            FROM health_visits_daily d
            JOIN robots r ON r.id = d.robot_id
            LEFT JOIN health_visit_baseline b ON b.robot_id = d.robot_id
            WHERE d.local_day = d.local_today - 1
            """
        )
        for row in visits:
            usual = (
                f", usual {float(row['median_visits']):g}"
                if row["median_visits"] is not None
                else ""
            )
            lines.append(f"{row['name']}: {_plural(row['visits'], 'visit')} yesterday{usual}")

        weights = await conn.fetch(
            """
            SELECT pet_name, recent_median, baseline_median
            FROM health_weight_trend
            WHERE recent_median IS NOT NULL
            """
        )
        for row in weights:
            line = f"{row['pet_name'] or 'Weight'}: {float(row['recent_median']):.2f} lb"
            if row["baseline_median"]:
                change = (
                    (float(row["recent_median"]) - float(row["baseline_median"]))
                    / float(row["baseline_median"])
                    * 100.0
                )
                # Words, not a sign: "down 1.2%" reads faster than "-1.2%".
                if f"{abs(change):.1f}" == "0.0":
                    line += " (steady vs 30-day)"
                else:
                    direction = "up" if change > 0 else "down"
                    line += f" ({direction} {abs(change):.1f}% vs 30-day)"
            lines.append(line)

        open_alerts = await conn.fetch(
            "SELECT title FROM health_alerts WHERE cleared_at IS NULL AND kind <> 'daily-digest'"
        )
        if open_alerts:
            lines.append("")
            lines.append("Currently watching:")
            lines.extend(f"- {row['title']}" for row in open_alerts)
        else:
            lines.append("")
            lines.append("Nothing flagged.")

        return "\n".join(lines) if lines else "No data yet."
