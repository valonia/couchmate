"""The room as a media player: title, picture, position, and play/pause/next/stop."""
from __future__ import annotations

from homeassistant.components.media_player import (
    MediaPlayerEntity,
    MediaPlayerEntityFeature,
    MediaPlayerState,
    MediaType,
)
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.update_coordinator import CoordinatorEntity
from homeassistant.util import dt as dt_util
import re

from . import CouchmateCoordinator
from .const import DOMAIN

EPISODE = re.compile(r"\bS(\d{1,3})\s*E(\d{1,4})\b", re.I)


def episode_info(m: dict) -> tuple[int | None, int | None, str | None]:
    """Season, episode and the episode's own name from a subtitle like "S21E03 · EN - NCIS (2003) - S21E03 - Lifeline"."""
    sub = (m.get("subtitle") or "").strip()
    hit = EPISODE.search(sub)
    season, episode = (int(hit.group(1)), int(hit.group(2))) if hit else (None, None)
    name = sub.split(" - ")[-1] if " - " in sub else sub.split("·")[-1]
    name = EPISODE.sub("", name).strip(" ·-") or None
    if name and m.get("title") and name.lower() == str(m["title"]).lower():
        name = None
    return season, episode, name


KIND = {"movie": MediaType.MOVIE, "episode": MediaType.TVSHOW, "channel": MediaType.CHANNEL, "song": MediaType.MUSIC, "music": MediaType.MUSIC}


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry, add: AddEntitiesCallback) -> None:
    add([CouchmateRoom(entry.runtime_data, entry)])


class CouchmateRoom(CoordinatorEntity[CouchmateCoordinator], MediaPlayerEntity):
    _attr_has_entity_name = True
    _attr_name = None
    _attr_media_image_remotely_accessible = False

    def __init__(self, coordinator: CouchmateCoordinator, entry: ConfigEntry) -> None:
        super().__init__(coordinator)
        self._attr_unique_id = f"{entry.entry_id}_room"
        self._attr_device_info = DeviceInfo(identifiers={(DOMAIN, entry.entry_id)}, name=entry.title, manufacturer="Couchmate",
                                            model="Server", configuration_url=coordinator.api.url + "/admin")
        self._pos_at = None
        self._update_position()

    @property
    def _d(self) -> dict:
        return self.coordinator.data or {}

    @property
    def _m(self) -> dict | None:
        return self._d.get("media")

    @property
    def state(self) -> MediaPlayerState:
        if not self._m:
            return MediaPlayerState.IDLE
        if self._d.get("waiting"):
            return MediaPlayerState.BUFFERING
        return MediaPlayerState.PLAYING if self._d.get("playing") else MediaPlayerState.PAUSED

    @property
    def supported_features(self) -> MediaPlayerEntityFeature:
        f = MediaPlayerEntityFeature(0)
        if self._m:
            f |= MediaPlayerEntityFeature.PLAY | MediaPlayerEntityFeature.PAUSE | MediaPlayerEntityFeature.STOP
            if not self._m.get("live"):
                f |= MediaPlayerEntityFeature.SEEK
            if self._d.get("canNext"):
                f |= MediaPlayerEntityFeature.NEXT_TRACK
        return f

    @property
    def _episode(self) -> bool:
        return bool(self._m and self._m.get("kind") == "episode")

    @property
    def media_title(self) -> str | None:
        if not self._m:
            return None
        if self._episode:
            season, episode, name = episode_info(self._m)
            if name:
                return name
            if season is not None:
                return f"S{season:02d}E{episode:02d}"
        return self._m.get("title")

    @property
    def media_series_title(self) -> str | None:
        return self._m.get("title") if self._episode else None

    @property
    def media_season(self) -> str | None:
        return str(episode_info(self._m)[0]) if self._episode and episode_info(self._m)[0] is not None else None

    @property
    def media_episode(self) -> str | None:
        return str(episode_info(self._m)[1]) if self._episode and episode_info(self._m)[1] is not None else None

    @property
    def media_artist(self) -> str | None:
        if not self._m:
            return None
        if self._episode:
            season, episode, _ = episode_info(self._m)
            return f"{self._m.get('title')} · S{season}E{episode}" if season is not None else self._m.get("title")
        return self._m.get("subtitle")

    @property
    def media_channel(self) -> str | None:
        return self._m.get("title") if self._m and self._m.get("live") else None

    @property
    def media_content_id(self) -> str | None:
        return f"{self._m['plugin']}:{self._m['id']}" if self._m else None

    @property
    def media_content_type(self) -> str | None:
        if not self._m:
            return None
        if self._m.get("plugin", "").endswith("youtube") and not self._m.get("kind"):
            return MediaType.VIDEO
        return KIND.get(self._m.get("kind") or "", MediaType.VIDEO)

    @property
    def media_image_url(self) -> str | None:
        return self.coordinator.api.image_url(self._m.get("image")) if self._m else None

    @property
    def media_duration(self) -> int | None:
        d = self._d.get("duration")
        return int(d) if d else None

    @property
    def media_position(self) -> int | None:
        return int(self._d.get("position") or 0) if self._m and not self._m.get("live") else None

    @property
    def media_position_updated_at(self):
        return self._pos_at if self.media_position is not None else None

    @property
    def extra_state_attributes(self) -> dict:
        return {"plugin": self._m.get("plugin") if self._m else None, "live": bool(self._m and self._m.get("live")),
                "viewers": self._d.get("members", []), "changed_by": self._d.get("changedBy")}

    def _update_position(self) -> None:
        self._pos_at = dt_util.utcnow()

    @callback
    def _handle_coordinator_update(self) -> None:
        self._update_position()
        super()._handle_coordinator_update()

    async def _act(self, action: str, **extra) -> None:
        await self.coordinator.api.control(action, **extra)
        await self.coordinator.async_request_refresh()

    async def async_media_play(self) -> None:
        await self._act("play")

    async def async_media_pause(self) -> None:
        await self._act("pause")

    async def async_media_play_pause(self) -> None:
        await self._act("toggle")

    async def async_media_stop(self) -> None:
        await self._act("stop")

    async def async_media_next_track(self) -> None:
        await self._act("next")

    async def async_media_seek(self, position: float) -> None:
        await self._act("seek", position=position)
