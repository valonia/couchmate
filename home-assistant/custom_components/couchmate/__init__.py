"""Couchmate: what plays in the room, with play/pause/next."""
from __future__ import annotations

from datetime import timedelta
import logging

from homeassistant.config_entries import ConfigEntry
from homeassistant.const import CONF_URL, Platform
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ConfigEntryAuthFailed
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, UpdateFailed

from .api import CouchmateApi, CouchmateAuthError, CouchmateError
from .const import CONF_PIN, DOMAIN, SCAN_SECONDS

_LOGGER = logging.getLogger(__name__)
PLATFORMS = [Platform.MEDIA_PLAYER]


class CouchmateCoordinator(DataUpdateCoordinator[dict]):
    def __init__(self, hass: HomeAssistant, entry: ConfigEntry, api: CouchmateApi) -> None:
        super().__init__(hass, _LOGGER, config_entry=entry, name=DOMAIN, update_interval=timedelta(seconds=SCAN_SECONDS))
        self.api = api

    queue: dict | None = None
    _queue_key: tuple | None = None

    async def _async_update_data(self) -> dict:
        try:
            now = await self.api.now()
            # The playlist: fetched again when what plays (or the list) changes.
            m, q = now.get("media"), now.get("queue")
            key = (m.get("plugin"), m.get("id"), q.get("title"), q.get("count")) if m and q else None
            if key is None:
                self.queue, self._queue_key = None, None
            elif key != self._queue_key:
                try:
                    self.queue = await self.api.queue()
                    self._queue_key = key
                except CouchmateError:
                    pass
            return now
        except CouchmateAuthError as e:
            raise ConfigEntryAuthFailed(str(e)) from e
        except CouchmateError as e:
            raise UpdateFailed(str(e)) from e


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    api = CouchmateApi(async_get_clientsession(hass), entry.data[CONF_URL], entry.data[CONF_PIN])
    coordinator = CouchmateCoordinator(hass, entry, api)
    await coordinator.async_config_entry_first_refresh()
    entry.runtime_data = coordinator
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    return await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
