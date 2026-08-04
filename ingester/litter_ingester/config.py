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


@dataclass(frozen=True)
class Config:
    whisker_username: str
    whisker_password: str
    database_url: str
    poll_interval_seconds: int
    activity_history_limit: int
    weight_history_limit: int
    log_level: str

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
        )
