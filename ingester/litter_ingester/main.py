"""Whisker -> Postgres ingester.

Runs forever. Two sources of data:

  * a websocket subscription, which fires as the unit changes state (cat
    detected, cycling, drawer full) -- this is what gives near-real-time rows;
  * a periodic reconcile poll, which re-reads activity history and pet weight
    history so anything missed during a disconnect gets backfilled.

Both paths are idempotent, so overlap is harmless.
"""

from __future__ import annotations

import asyncio
import contextlib
import logging
import signal
from typing import Any

from pylitterbot import Account, LitterRobot4
from pylitterbot.event import EVENT_UPDATE
from pylitterbot.exceptions import LitterRobotLoginException

from . import store
from .config import Config
from .health import HealthMonitor
from .migrate import run_migrations
from .notify import Notifier

_LOGGER = logging.getLogger("litter_ingester")

# How long to wait before rebuilding the whole session after a transient error.
_RECONNECT_DELAY_SECONDS = 60

# Bad credentials won't fix themselves, and hammering Cognito with failed SRP
# attempts every minute risks rate limiting or locking the Whisker account.
# Back off hard, but keep retrying: a password change should recover on its own
# once the operator updates .env and restarts.
_AUTH_FAILURE_DELAY_SECONDS = 900


class Ingester:
    def __init__(self, config: Config, pool: Any) -> None:
        self._config = config
        self._pool = pool
        self._account: Account | None = None
        self._write_queue: asyncio.Queue[Any] = asyncio.Queue()

    async def run(self) -> None:
        """Connect and stay connected, rebuilding the session on failure."""
        while True:
            try:
                await self._run_session()
            except asyncio.CancelledError:
                raise
            except LitterRobotLoginException as exc:
                _LOGGER.error(
                    "Whisker login rejected: %s. Check WHISKER_USERNAME and "
                    "WHISKER_PASSWORD, then restart. Retrying in %ss.",
                    exc,
                    _AUTH_FAILURE_DELAY_SECONDS,
                )
                await self._record_failure(exc)
                await asyncio.sleep(_AUTH_FAILURE_DELAY_SECONDS)
            except Exception as exc:  # noqa: BLE001 - top-level supervisor
                _LOGGER.exception(
                    "session failed; reconnecting in %ss", _RECONNECT_DELAY_SECONDS
                )
                await self._record_failure(exc)
                await asyncio.sleep(_RECONNECT_DELAY_SECONDS)

    async def _record_failure(self, exc: BaseException) -> None:
        """Persist the real error so /health/ingest can show it, and drop the
        dead session."""
        try:
            run_id = await store.start_sync_run(self._pool, "session")
            await store.finish_sync_run(
                self._pool, run_id, error=f"{type(exc).__name__}: {exc}"[:1000]
            )
        except Exception:  # noqa: BLE001 - the database may be down too
            _LOGGER.exception("could not record session failure")
        await self.disconnect_account()

    async def _run_session(self) -> None:
        account = Account()
        self._account = account
        await account.connect(
            username=self._config.whisker_username,
            password=self._config.whisker_password,
            load_robots=True,
            load_pets=True,
            subscribe_for_updates=True,
            robot_types={LitterRobot4},
        )

        robots = list(account.robots)
        if not robots:
            raise RuntimeError("no Litter-Robot 4 found on this Whisker account")
        _LOGGER.info(
            "connected: %s", ", ".join(f"{r.name} ({r.serial})" for r in robots)
        )

        for robot in robots:
            await store.upsert_robot(self._pool, robot)
            # The callback runs in the websocket's task; hand the robot off to
            # the writer so a slow DB never stalls the socket.
            robot.on(EVENT_UPDATE, self._make_update_handler(robot))

        await asyncio.gather(
            self._writer_loop(),
            self._poll_loop(),
        )

    def _make_update_handler(self, robot: Any):
        def _handler(*_args: Any, **_kwargs: Any) -> None:
            self._write_queue.put_nowait(robot)

        return _handler

    async def _writer_loop(self) -> None:
        """Drain websocket updates into robot_states."""
        while True:
            robot = await self._write_queue.get()
            try:
                if await store.insert_state_if_changed(self._pool, robot):
                    _LOGGER.info(
                        "state change: %s status=%s litter=%s drawer=%s",
                        robot.name,
                        robot.status_code,
                        robot.litter_level,
                        robot.waste_drawer_level,
                    )
            except Exception:  # noqa: BLE001 - one bad update must not kill the loop
                _LOGGER.exception("failed writing state for %s", robot.name)
            finally:
                self._write_queue.task_done()

    async def _poll_loop(self) -> None:
        """Periodically reconcile history so disconnects don't lose data."""
        while True:
            await self._reconcile()
            await asyncio.sleep(self._config.poll_interval_seconds)

    async def _reconcile(self) -> None:
        assert self._account is not None
        run_id = await store.start_sync_run(self._pool, "poll")
        events = states = weights = 0
        try:
            for robot in self._account.robots:
                await robot.refresh()
                await store.upsert_robot(self._pool, robot)
                if await store.insert_state_if_changed(self._pool, robot):
                    states += 1

                activities = await robot.get_activity_history(
                    limit=self._config.activity_history_limit
                )
                events += await store.insert_events(
                    self._pool, str(robot.id), activities
                )

            await self._account.load_pets()
            for pet in self._account.pets:
                await store.upsert_pet(self._pool, pet)
                measurements = await pet.fetch_weight_history(
                    limit=self._config.weight_history_limit
                )
                weights += await store.insert_weight_readings(
                    self._pool, str(pet.id), measurements
                )

            await store.finish_sync_run(
                self._pool, run_id, events=events, states=states, weights=weights
            )
            _LOGGER.info(
                "reconcile ok: %d events, %d states, %d weights",
                events,
                states,
                weights,
            )
        except Exception as exc:  # noqa: BLE001 - recorded, then re-raised
            await store.finish_sync_run(
                self._pool,
                run_id,
                events=events,
                states=states,
                weights=weights,
                error=f"{type(exc).__name__}: {exc}",
            )
            raise

    async def disconnect_account(self) -> None:
        if self._account is not None:
            with contextlib.suppress(Exception):
                await self._account.disconnect()
            self._account = None


async def async_main() -> None:
    config = Config.from_env()
    logging.basicConfig(
        level=config.log_level,
        format="%(asctime)s %(levelname)-7s %(name)s: %(message)s",
    )

    pool = await store.create_pool(config.database_url)
    await run_migrations(pool)

    ingester = Ingester(config, pool)
    tasks = [asyncio.create_task(ingester.run())]

    # The health monitor runs beside the Whisker session rather than inside
    # it, and touches only the database. That separation is the point: the
    # most valuable thing it reports is that the session above has stopped
    # working, which it could not do if a dead session took it down too.
    notifier = Notifier(config)
    if notifier.enabled:
        _LOGGER.info(
            "notifications enabled: %s, checking every %ss",
            config.ntfy_base_url,
            config.health_interval_seconds,
        )
        tasks.append(asyncio.create_task(HealthMonitor(pool, config, notifier).run()))
    else:
        _LOGGER.info("notifications disabled (NTFY_TOPIC is not set)")

    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        loop.add_signal_handler(sig, lambda: [t.cancel() for t in tasks])

    try:
        await asyncio.gather(*tasks)
    except asyncio.CancelledError:
        _LOGGER.info("shutting down")
    finally:
        await ingester.disconnect_account()
        await pool.close()


def main() -> None:
    asyncio.run(async_main())


if __name__ == "__main__":
    main()
