"""Set up Couchmate: the server's address and the room's PIN code."""
from __future__ import annotations

from typing import Any

import voluptuous as vol

from homeassistant.config_entries import ConfigFlow, ConfigFlowResult
from homeassistant.const import CONF_URL
from homeassistant.helpers.aiohttp_client import async_get_clientsession

from .api import CouchmateApi, CouchmateAuthError, CouchmateError
from .const import CONF_PIN, DOMAIN


class CouchmateConfigFlow(ConfigFlow, domain=DOMAIN):
    VERSION = 1

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        errors: dict[str, str] = {}
        if user_input is not None:
            url = user_input[CONF_URL].strip().rstrip("/")
            if not url.startswith(("http://", "https://")):
                url = "http://" + url
            api = CouchmateApi(async_get_clientsession(self.hass), url, user_input[CONF_PIN])
            try:
                info = await api.info()
                await api.now()
            except CouchmateAuthError:
                errors["base"] = "invalid_auth"
            except CouchmateError:
                errors["base"] = "cannot_connect"
            else:
                await self.async_set_unique_id(url)
                self._abort_if_unique_id_configured()
                return self.async_create_entry(title=info.get("name") or "Couchmate", data={CONF_URL: url, CONF_PIN: user_input[CONF_PIN]})
        schema = vol.Schema({
            vol.Required(CONF_URL, default=(user_input or {}).get(CONF_URL, "http://")): str,
            vol.Required(CONF_PIN): str,
        })
        return self.async_show_form(step_id="user", data_schema=schema, errors=errors)
