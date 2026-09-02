"""Runtime configuration, read from the environment."""

from __future__ import annotations

import os
from dataclasses import dataclass


class ConfigError(RuntimeError):
    """Raised when required configuration is missing."""


def _required(name: str) -> str:
    value = os.environ.get(name)
    if not value:
        raise ConfigError(f"{name} is required but not set")
    return value


def _int(name: str, default: int) -> int:
    return int(os.environ.get(name, str(default)))


def _float(name: str, default: float) -> float:
    return float(os.environ.get(name, str(default)))


@dataclass(frozen=True)
class Config:
    whisker_username: str
    whisker_password: str
    database_url: str
    poll_interval_seconds: int
    activity_history_limit: int
    weight_history_limit: int
    log_level: str

    # --- ntfy ---------------------------------------------------------------
    # No topic means no notifier. The health evaluation is skipped entirely
    # rather than running and discarding its results.
    ntfy_base_url: str
    ntfy_topic: str
    ntfy_urgent_topic: str
    ntfy_token: str
    ntfy_click_url: str

    # --- health evaluation --------------------------------------------------
    health_interval_seconds: int
    health_min_history_days: int
    health_cooldown_hours: int
    no_visit_hours: float
    cluster_visits: int
    cluster_window_minutes: int
    frequency_mad_multiple: float
    frequency_min_delta: float
    duration_mad_multiple: float
    duration_min_visits: int
    weight_warn_percent: float
    weight_critical_percent: float
    weight_rapid_percent: float
    stale_ingest_minutes: int

    @property
    def notifications_enabled(self) -> bool:
        return bool(self.ntfy_topic)

    @classmethod
    def from_env(cls) -> Config:
        return cls(
            whisker_username=_required("WHISKER_USERNAME"),
            whisker_password=_required("WHISKER_PASSWORD"),
            database_url=_required("DATABASE_URL"),
            poll_interval_seconds=int(os.environ.get("POLL_INTERVAL_SECONDS", "300")),
            activity_history_limit=int(os.environ.get("ACTIVITY_HISTORY_LIMIT", "100")),
            weight_history_limit=int(os.environ.get("WEIGHT_HISTORY_LIMIT", "50")),
            log_level=os.environ.get("LOG_LEVEL", "INFO").upper(),
            ntfy_base_url=os.environ.get("NTFY_BASE_URL", "https://ntfy.sh").rstrip("/"),
            ntfy_topic=os.environ.get("NTFY_TOPIC", "").strip(),
            # Falls back to the main topic, so a single-topic setup works with
            # one variable set. Split them to give emergencies their own sound.
            ntfy_urgent_topic=(
                os.environ.get("NTFY_URGENT_TOPIC", "").strip()
                or os.environ.get("NTFY_TOPIC", "").strip()
            ),
            ntfy_token=os.environ.get("NTFY_TOKEN", "").strip(),
            ntfy_click_url=os.environ.get("NTFY_CLICK_URL", "").strip(),
            health_interval_seconds=_int("HEALTH_INTERVAL_SECONDS", 600),
            health_min_history_days=_int("HEALTH_MIN_HISTORY_DAYS", 14),
            health_cooldown_hours=_int("HEALTH_COOLDOWN_HOURS", 6),
            no_visit_hours=_float("HEALTH_NO_VISIT_HOURS", 18),
            cluster_visits=_int("HEALTH_CLUSTER_VISITS", 3),
            cluster_window_minutes=_int("HEALTH_CLUSTER_WINDOW_MINUTES", 60),
            frequency_mad_multiple=_float("HEALTH_FREQUENCY_MAD_MULTIPLE", 3.0),
            frequency_min_delta=_float("HEALTH_FREQUENCY_MIN_DELTA", 2.0),
            duration_mad_multiple=_float("HEALTH_DURATION_MAD_MULTIPLE", 3.0),
            duration_min_visits=_int("HEALTH_DURATION_MIN_VISITS", 2),
            weight_warn_percent=_float("HEALTH_WEIGHT_WARN_PERCENT", 5.0),
            weight_critical_percent=_float("HEALTH_WEIGHT_CRITICAL_PERCENT", 10.0),
            weight_rapid_percent=_float("HEALTH_WEIGHT_RAPID_PERCENT", 8.0),
            stale_ingest_minutes=_int("HEALTH_STALE_INGEST_MINUTES", 60),
        )
