"""Talks to a Couchmate server: what plays now, and play/pause/next."""
from __future__ import annotations

from typing import Any

import aiohttp


class CouchmateError(Exception):
    """The server could not be reached or said no."""


class CouchmateAuthError(CouchmateError):
    """Wrong PIN code."""


class CouchmateApi:
    def __init__(self, session: aiohttp.ClientSession, url: str, pin: str) -> None:
        self._session = session
        self.url = url.rstrip("/")
        self._pin = pin

    async def _request(self, method: str, path: str, body: dict | None = None) -> Any:
        try:
            async with self._session.request(
                method, f"{self.url}{path}", json=body, headers={"x-pin": self._pin},
                timeout=aiohttp.ClientTimeout(total=20),
            ) as r:
                data = await r.json(content_type=None)
                if r.status == 401 or (isinstance(data, dict) and data.get("code") == "pin"):
                    raise CouchmateAuthError("Wrong PIN code")
                if r.status >= 400:
                    raise CouchmateError(data.get("error") if isinstance(data, dict) else str(r.status))
                return data
        except (aiohttp.ClientError, TimeoutError) as e:
            raise CouchmateError(str(e)) from e

    async def info(self) -> dict:
        return await self._request("GET", "/api/info")

    async def now(self) -> dict:
        return await self._request("GET", "/api/now?lang=sv")

    async def queue(self) -> dict | None:
        return await self._request("GET", "/api/queue?lang=sv")

    async def control(self, action: str, **extra: Any) -> dict:
        return await self._request("POST", "/api/control", {"action": action, "by": "Home Assistant", **extra})

    def image_url(self, image: str | None) -> str | None:
        if not image:
            return None
        if image.startswith("/"):
            sep = "&" if "?" in image else "?"
            return f"{self.url}{image}{sep}pin={self._pin}"
        return image
