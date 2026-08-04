"""Minimal forward-only SQL migration runner.

Plain .sql files keep the schema readable to whatever reads it later --
psql, EF Core scaffolding, or a human. Files run once, in filename order.
"""

from __future__ import annotations

import logging
import os
from pathlib import Path

import asyncpg

_LOGGER = logging.getLogger(__name__)

# Source checkout layout: <repo>/ingester/litter_ingester/migrate.py.
# Once pip-installed the package moves to site-packages, so the container sets
# MIGRATIONS_DIR explicitly.
_DEFAULT_MIGRATIONS_DIR = Path(__file__).resolve().parents[2] / "db" / "migrations"


def migrations_dir() -> Path:
    override = os.environ.get("MIGRATIONS_DIR")
    return Path(override) if override else _DEFAULT_MIGRATIONS_DIR


async def run_migrations(pool: asyncpg.Pool, directory: Path | None = None) -> None:
    directory = directory or migrations_dir()
    files = sorted(directory.glob("*.sql"))
    if not files:
        _LOGGER.warning("no migrations found in %s", directory)
        return

    async with pool.acquire() as conn:
        await conn.execute(
            """
            CREATE TABLE IF NOT EXISTS schema_migrations (
                version    text PRIMARY KEY,
                applied_at timestamptz NOT NULL DEFAULT now()
            )
            """
        )
        applied = {
            row["version"]
            for row in await conn.fetch("SELECT version FROM schema_migrations")
        }

        for path in files:
            if path.name in applied:
                continue
            _LOGGER.info("applying migration %s", path.name)
            # One transaction per migration: a failure leaves the previous
            # ones applied and this one entirely rolled back.
            async with conn.transaction():
                await conn.execute(path.read_text())
                await conn.execute(
                    "INSERT INTO schema_migrations (version) VALUES ($1)", path.name
                )
