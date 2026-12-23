"""UI setup and connection reconfiguration for HA 2026.12."""

import probatio as vol
from homeassistant.config_entries import ConfigFlow, OptionsFlow
from homeassistant.const import CONF_HOST
from homeassistant.core import callback
from homeassistant.helpers.aiohttp_client import async_get_clientsession

from .api import CannotConnect, WhiskyClient
from .const import CONF_INTERVAL, DEFAULT_INTERVAL, DOMAIN
from .model import InvalidData, validate_host


class WhiskyConfigFlow(ConfigFlow, domain=DOMAIN):
    VERSION = 1

    async def _validate(self, user_input):
        host = validate_host(user_input[CONF_HOST])
        if any(entry.data[CONF_HOST] == host and entry.entry_id != self.context.get("entry_id") for entry in self._async_current_entries()):
            return host, "already_configured"
        await WhiskyClient(async_get_clientsession(self.hass), host).fetch()
        return host, None

    async def async_step_user(self, user_input=None):
        errors = {}
        if user_input is not None:
            try:
                host, duplicate = await self._validate(user_input)
            except InvalidData:
                errors["base"] = "invalid_data"
            except CannotConnect:
                errors["base"] = "cannot_connect"
            else:
                if duplicate:
                    return self.async_abort(reason=duplicate)
                # Firmware has no device identity. Never use mutable IP as unique_id.
                return self.async_create_entry(title="Whisky-Buddy", data={CONF_HOST: host})
        return self.async_show_form(
            step_id="user", data_schema=vol.Schema({vol.Required(CONF_HOST): str}), errors=errors,
        )

    async def async_step_reconfigure(self, user_input=None):
        entry = self._get_reconfigure_entry()
        errors = {}
        if user_input is not None:
            try:
                host, duplicate = await self._validate(user_input)
            except InvalidData:
                errors["base"] = "invalid_data"
            except CannotConnect:
                errors["base"] = "cannot_connect"
            else:
                if duplicate:
                    return self.async_abort(reason=duplicate)
                return self.async_update_reload_and_abort(entry, data_updates={CONF_HOST: host})
        return self.async_show_form(
            step_id="reconfigure", errors=errors,
            data_schema=vol.Schema({vol.Required(CONF_HOST, default=entry.data[CONF_HOST]): str}),
        )

    @staticmethod
    @callback
    def async_get_options_flow(config_entry):
        return WhiskyOptionsFlow()


class WhiskyOptionsFlow(OptionsFlow):
    async def async_step_init(self, user_input=None):
        if user_input is not None:
            return self.async_create_entry(title="", data=user_input)
        return self.async_show_form(
            step_id="init",
            data_schema=vol.Schema({
                vol.Required(CONF_INTERVAL, default=self.config_entry.options.get(CONF_INTERVAL, DEFAULT_INTERVAL)):
                    vol.All(int, vol.Range(min=30, max=3600)),
            }),
        )
