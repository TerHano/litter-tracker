"""All Postgres writes live here. Nothing else in the service touches SQL."""

from __future__ import annotations

import hashlib
import json
import logging
import re
from decimal import Decimal
from datetime import date, datetime, timezone
from typing import Any

import asyncpg

_LOGGER = logging.getLogger(__name__)

# Columns that define a meaningful state change. Anything outside this list
# (signal strength, heartbeat counters, timestamps) can churn without
# producing a new robot_states row.
_STATE_FIELDS = (
    "status_code",
    "status_text",
    "is_online",
    "is_sleeping",
    "litter_level",
    "litter_level_calculated",
    "litter_level_state",
    "waste_drawer_level",
    "is_waste_drawer_full",
    "cycle_count",
    "cycles_after_drawer_full",
    "cycle_capacity",
    "scoops_saved_count",
    "pet_weight",
    "power_status",
    "firmware",
    "hopper_status",
    "is_hopper_removed",
    "globe_motor_fault_status",
    "usb_fault_status",
    "wifi_mode_status",
)


def _jsonable(value: Any) -> Any:
    """Coerce pylitterbot's enums/datetimes into something json.dumps accepts."""
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if hasattr(value, "value"):  # enum
        return value.value
    return str(value)


def _dumps(payload: Any) -> str:
    return json.dumps(payload, default=_jsonable)


# "Clean Cycles: 101" / "Pet Weight Recorded: 12.87 lbs" / "Litter Dispensed: 92"
_ACTION_WITH_VALUE = re.compile(
    r"^(?P<code>[^:]+):\s*(?P<value>-?\d+(?:\.\d+)?)\s*(?P<unit>[A-Za-z%]*)\s*$"
)


def split_action(raw: str) -> tuple[str, Decimal | None, str | None]:
    """Separate an activity's code from any measurement baked into it.

    pylitterbot returns LitterBoxStatus enums for the operational states ("CD",
    "CCP") but plain descriptive strings for everything else, with the reading
    embedded. Storing those verbatim gave action_code unbounded cardinality --
    every clean cycle was its own "code" -- so the number is split out here.
    Unrecognised shapes are left whole rather than guessed at.
    """
    match = _ACTION_WITH_VALUE.match(raw)
    if not match:
        return raw.strip(), None, None
    unit = match.group("unit").strip()
    # Decimal, not float: asyncpg writes a float to a numeric column as its
    # exact binary expansion, so 12.87 becomes ~50 decimal places and overflows
    # any consumer using a fixed-precision decimal type.
    return (
        match.group("code").strip(),
        Decimal(match.group("value")),
        unit or None,
    )


def _as_str(value: Any) -> str | None:
    if value is None:
        return None
    return str(getattr(value, "value", value))


def _as_date(value: Any) -> date | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    try:
        return date.fromisoformat(str(value)[:10])
    except ValueError:
        return None


def _as_utc(value: datetime | date) -> datetime:
    """Normalize to an aware UTC datetime.

    Activity.timestamp is typed `datetime | date`; a bare date shows up for
    day-granularity history rows, and naive datetimes come back from the API
    already in UTC.
    """
    if not isinstance(value, datetime):
        value = datetime(value.year, value.month, value.day)
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _state_hash(values: dict[str, Any]) -> str:
    digest = hashlib.sha256()
    for field in _STATE_FIELDS:
        digest.update(f"{field}={values.get(field)!r}\x1f".encode())
    return digest.hexdigest()


async def create_pool(database_url: str) -> asyncpg.Pool:
    pool = await asyncpg.create_pool(database_url, min_size=1, max_size=5)
    assert pool is not None  # create_pool only returns None when closing
    return pool


async def upsert_robot(pool: asyncpg.Pool, robot: Any) -> None:
    await pool.execute(
        """
        INSERT INTO robots (id, serial, name, model, setup_date, timezone)
        VALUES ($1, $2, $3, $4, $5, $6)
        ON CONFLICT (id) DO UPDATE SET
            serial       = EXCLUDED.serial,
            name         = EXCLUDED.name,
            model        = EXCLUDED.model,
            setup_date   = EXCLUDED.setup_date,
            timezone     = EXCLUDED.timezone,
            last_seen_at = now()
        """,
        str(robot.id),
        robot.serial or None,
        robot.name or None,
        _as_str(robot.model),
        robot.setup_date,
        _as_str(robot.timezone),
    )


async def insert_state_if_changed(pool: asyncpg.Pool, robot: Any) -> bool:
    """Write a state snapshot, unless it is identical to the previous one.

    Returns True if a row was written.
    """
    values: dict[str, Any] = {
        "status_code": _as_str(robot.status_code),
        "status_text": robot.status_text,
        "is_online": robot.is_online,
        "is_sleeping": robot.is_sleeping,
        "litter_level": robot.litter_level,
        "litter_level_calculated": robot.litter_level_calculated,
        "litter_level_state": _as_str(robot.litter_level_state),
        "waste_drawer_level": robot.waste_drawer_level,
        "is_waste_drawer_full": robot.is_waste_drawer_full,
        "cycle_count": robot.cycle_count,
        "cycles_after_drawer_full": robot.cycles_after_drawer_full,
        "cycle_capacity": robot.cycle_capacity,
        "scoops_saved_count": robot.scoops_saved_count,
        "pet_weight": robot.pet_weight,
        "power_status": _as_str(robot.power_status),
        "firmware": robot.firmware,
        "hopper_status": _as_str(robot.hopper_status),
        "is_hopper_removed": robot.is_hopper_removed,
        "globe_motor_fault_status": _as_str(robot.globe_motor_fault_status),
        "usb_fault_status": _as_str(robot.usb_fault_status),
        "wifi_mode_status": _as_str(robot.wifi_mode_status),
    }
    digest = _state_hash(values)
    robot_id = str(robot.id)

    async with pool.acquire() as conn:
        # The websocket handler and the reconcile poll can both land here at
        # once. "Same as the previous row?" spans a SELECT and an INSERT, which
        # no constraint can enforce, so serialize per robot for the duration.
        # The lock is released when the transaction ends.
        async with conn.transaction():
            await conn.execute(
                "SELECT pg_advisory_xact_lock(hashtext($1))", robot_id
            )

            previous = await conn.fetchval(
                """
                SELECT state_hash FROM robot_states
                WHERE robot_id = $1
                ORDER BY observed_at DESC, id DESC
                LIMIT 1
                """,
                robot_id,
            )
            if previous == digest:
                return False

            # When *we* saw this state. The unit's own last_seen is recorded
            # alongside but never used for ordering -- on a real LR4 it was
            # observed frozen for weeks, which silently pinned "current state"
            # to a stale row.
            unit_last_seen = robot.last_seen
            await conn.execute(
                f"""
                INSERT INTO robot_states (
                    robot_id, observed_at, unit_last_seen,
                    {", ".join(_STATE_FIELDS)}, state_hash, raw
                ) VALUES (
                    $1, $2, $3,
                    {", ".join(f"${i}" for i in range(4, 4 + len(_STATE_FIELDS)))},
                    ${4 + len(_STATE_FIELDS)}, ${5 + len(_STATE_FIELDS)}::jsonb
                )
                """,
                robot_id,
                datetime.now(timezone.utc),
                _as_utc(unit_last_seen) if unit_last_seen else None,
                *(values[field] for field in _STATE_FIELDS),
                digest,
                _dumps(robot.to_dict()),
            )
    return True


async def insert_events(pool: asyncpg.Pool, robot_id: str, activities: list[Any]) -> int:
    """Insert activity history rows, ignoring ones already stored."""
    if not activities:
        return 0

    rows = []
    for activity in activities:
        action = activity.action
        raw_code = _as_str(action) or "UNKNOWN"
        code, value, unit = split_action(raw_code)
        text = getattr(action, "name", None) or str(action)
        rows.append(
            (
                robot_id,
                _as_utc(activity.timestamp),
                code,
                text,
                value,
                unit,
                _dumps({"action": raw_code, "text": text}),
            )
        )

    async with pool.acquire() as conn:
        # executemany has no RETURNING, so count what landed by diffing.
        before = await conn.fetchval(
            "SELECT count(*) FROM robot_events WHERE robot_id = $1", robot_id
        )
        await conn.executemany(
            """
            INSERT INTO robot_events (
                robot_id, occurred_at, action_code, action_text,
                action_value, action_unit, raw
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
            ON CONFLICT ON CONSTRAINT robot_events_unique DO NOTHING
            """,
            rows,
        )
        after = await conn.fetchval(
            "SELECT count(*) FROM robot_events WHERE robot_id = $1", robot_id
        )
    return int(after - before)


async def upsert_pet(pool: asyncpg.Pool, pet: Any) -> None:
    await pool.execute(
        """
        INSERT INTO pets (
            id, name, pet_type, breed, gender, birthday, adoption_date,
            is_fixed, is_active, environment_type, diet, weight,
            last_weight_reading, raw
        ) VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::jsonb
        )
        ON CONFLICT (id) DO UPDATE SET
            name                = EXCLUDED.name,
            pet_type            = EXCLUDED.pet_type,
            breed               = EXCLUDED.breed,
            gender              = EXCLUDED.gender,
            birthday            = EXCLUDED.birthday,
            adoption_date       = EXCLUDED.adoption_date,
            is_fixed            = EXCLUDED.is_fixed,
            is_active           = EXCLUDED.is_active,
            environment_type    = EXCLUDED.environment_type,
            diet                = EXCLUDED.diet,
            weight              = EXCLUDED.weight,
            last_weight_reading = EXCLUDED.last_weight_reading,
            raw                 = EXCLUDED.raw,
            last_seen_at        = now()
        """,
        str(pet.id),
        pet.name or None,
        _as_str(pet.pet_type),
        _as_str(pet.breed),
        _as_str(pet.gender),
        _as_date(pet.birthday),
        _as_date(pet.adoption_date),
        pet.is_fixed,
        pet.is_active,
        _as_str(pet.environment_type),
        _as_str(pet.diet),
        pet.weight,
        pet.last_weight_reading,
        _dumps(getattr(pet, "_data", {})),
    )


async def insert_weight_readings(
    pool: asyncpg.Pool, pet_id: str, measurements: list[Any]
) -> int:
    if not measurements:
        return 0

    rows = [
        (pet_id, _as_utc(m.timestamp), float(m.weight))
        for m in measurements
        if m.weight is not None
    ]
    if not rows:
        return 0

    async with pool.acquire() as conn:
        before = await conn.fetchval(
            "SELECT count(*) FROM pet_weight_readings WHERE pet_id = $1", pet_id
        )
        await conn.executemany(
            """
            INSERT INTO pet_weight_readings (pet_id, recorded_at, weight)
            VALUES ($1, $2, $3)
            ON CONFLICT ON CONSTRAINT pet_weight_readings_unique DO NOTHING
            """,
            rows,
        )
        after = await conn.fetchval(
            "SELECT count(*) FROM pet_weight_readings WHERE pet_id = $1", pet_id
        )
    return int(after - before)


async def start_sync_run(pool: asyncpg.Pool, mode: str) -> int:
    return int(
        await pool.fetchval(
            "INSERT INTO sync_runs (mode) VALUES ($1) RETURNING id", mode
        )
    )


async def finish_sync_run(
    pool: asyncpg.Pool,
    run_id: int,
    *,
    events: int = 0,
    states: int = 0,
    weights: int = 0,
    error: str | None = None,
) -> None:
    await pool.execute(
        """
        UPDATE sync_runs SET
            finished_at     = now(),
            events_written  = $2,
            states_written  = $3,
            weights_written = $4,
            error           = $5
        WHERE id = $1
        """,
        run_id,
        events,
        states,
        weights,
        error,
    )
