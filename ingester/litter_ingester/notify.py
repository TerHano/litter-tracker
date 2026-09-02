"""ntfy publishing.

Deliberately urllib rather than aiohttp or httpx: this is one POST with three
headers, and the ingester's only hard dependencies are pylitterbot and
asyncpg. The blocking call runs in a thread so it can never stall the
websocket writer.
"""

from __future__ import annotations

import asyncio
import logging
import urllib.error
import urllib.request
from dataclasses import dataclass

from .config import Config

_LOGGER = logging.getLogger(__name__)

_TIMEOUT_SECONDS = 15

# ntfy takes 1 (min) to 5 (max). Critical earns 5 -- it bypasses the phone's
# do-not-disturb, which is the entire reason for separating the tiers.
_PRIORITY = {"critical": "5", "warning": "4", "info": "3"}

# Shown as the notification's icon row in the ntfy app.
_TAGS = {
    "visit-cluster": "rotating_light,cat",
    "no-visits": "rotating_light,hourglass",
    "long-visits": "warning,hourglass",
    "visit-frequency-high": "chart_with_upwards_trend,cat",
    "visit-frequency-low": "chart_with_downwards_trend,cat",
    "weight-loss": "scales",
    "weight-loss-rapid": "rotating_light,scales",
    "ingest-stale": "satellite,warning",
    "daily-digest": "bar_chart",
}


class NotifyError(RuntimeError):
    """The message did not reach ntfy."""


@dataclass(frozen=True)
class Message:
    kind: str
    severity: str
    title: str
    body: str


def _ascii(value: str) -> str:
    """ntfy reads Title from an HTTP header, which is latin-1 on the wire.

    The body is sent as UTF-8 and needs no folding; only the title does.
    """
    return value.encode("ascii", "replace").decode("ascii")


class Notifier:
    def __init__(self, config: Config) -> None:
        self._config = config

    @property
    def enabled(self) -> bool:
        return self._config.notifications_enabled

    def _topic(self, severity: str) -> str:
        if severity == "critical" and self._config.ntfy_urgent_topic:
            return self._config.ntfy_urgent_topic
        return self._config.ntfy_topic

    async def send(self, message: Message) -> None:
        """Publish, or raise NotifyError. Callers record the failure on the
        alert row rather than dropping it, so a broken topic is visible in the
        dashboard instead of being silently absent."""
        if not self.enabled:
            return
        await asyncio.to_thread(self._post, message)

    def _post(self, message: Message) -> None:
        cfg = self._config
        url = f"{cfg.ntfy_base_url}/{self._topic(message.severity)}"
        headers = {
            "Title": _ascii(message.title),
            "Priority": _PRIORITY.get(message.severity, "3"),
            "Content-Type": "text/plain; charset=utf-8",
        }
        if tags := _TAGS.get(message.kind):
            headers["Tags"] = tags
        if cfg.ntfy_click_url:
            # Tapping the notification opens the dashboard rather than the
            # ntfy app, which is where you actually want to look.
            headers["Click"] = cfg.ntfy_click_url
        if cfg.ntfy_token:
            headers["Authorization"] = f"Bearer {cfg.ntfy_token}"

        request = urllib.request.Request(
            url, data=message.body.encode("utf-8"), headers=headers, method="POST"
        )
        try:
            with urllib.request.urlopen(request, timeout=_TIMEOUT_SECONDS) as response:
                if response.status >= 300:
                    raise NotifyError(f"ntfy returned {response.status}")
        except urllib.error.HTTPError as exc:
            raise NotifyError(f"ntfy returned {exc.code}: {exc.reason}") from exc
        except OSError as exc:
            raise NotifyError(f"ntfy unreachable: {exc}") from exc
        _LOGGER.info("notified: %s (%s)", message.title, message.kind)
