"""Authenticated, admin-only archive access; no unauthenticated sample URLs."""

from copy import deepcopy

import probatio as vol
from homeassistant.components import websocket_api
from homeassistant.config_entries import ConfigEntryState
from homeassistant.const import CONF_HOST
from homeassistant.core import callback

from .const import DOMAIN
from .model import archive_page


def _coordinator(hass, connection, msg):
    entry = hass.config_entries.async_get_entry(msg["entry_id"])
    if entry is None or entry.domain != DOMAIN or entry.state is not ConfigEntryState.LOADED:
        connection.send_error(msg["id"], "not_found", "Whisky-Buddy ist nicht eingerichtet oder nicht geladen.")
        return None
    return entry.runtime_data


@websocket_api.websocket_command({"type": "whisky_buddy/entries"})
@websocket_api.require_admin
@callback
def entries(hass, connection, msg):
    connection.send_result(msg["id"], [
        {"entry_id": entry.entry_id, "title": entry.title, "website_url": f"http://{entry.data[CONF_HOST]}/"}
        for entry in hass.config_entries.async_entries(DOMAIN)
        if entry.state is ConfigEntryState.LOADED
    ])


@websocket_api.websocket_command({
    "type": "whisky_buddy/archive",
    vol.Required("entry_id"): str,
    vol.Optional("search", default=""): vol.All(str, vol.Length(max=200)),
    vol.Optional("water_only", default=False): bool,
    vol.Optional("latest_tasting", default=False): bool,
    vol.Optional("offset", default=0): vol.All(int, vol.Range(min=0)),
    vol.Optional("limit", default=50): vol.All(int, vol.Range(min=1, max=100)),
})
@websocket_api.require_admin
@callback
def archive(hass, connection, msg):
    if (coordinator := _coordinator(hass, connection, msg)) is None:
        return
    result = archive_page(
        coordinator.archive.data, hass.config.time_zone,
        msg["search"], msg["water_only"], msg["offset"], msg["limit"], msg["latest_tasting"],
    )
    result.update(coordinator.snapshot())
    connection.send_result(msg["id"], result)


@websocket_api.websocket_command({"type": "whisky_buddy/export", vol.Required("entry_id"): str})
@websocket_api.require_admin
@callback
def export(hass, connection, msg):
    if (coordinator := _coordinator(hass, connection, msg)) is not None:
        connection.send_result(msg["id"], {"format": "whisky-buddy-ha", **deepcopy(coordinator.archive.data)})


def async_register_commands(hass):
    for command in (entries, archive, export, synchronize):
        websocket_api.async_register_command(hass, command)


@websocket_api.websocket_command({"type": "whisky_buddy/sync", vol.Required("entry_id"): str})
@websocket_api.require_admin
@websocket_api.async_response
async def synchronize(hass, connection, msg):
    if (coordinator := _coordinator(hass, connection, msg)) is None:
        return
    await coordinator.async_refresh()
    if not coordinator.online:
        connection.send_error(msg["id"], "sync_failed", coordinator.error or "Sicherung fehlgeschlagen.")
    else:
        connection.send_result(msg["id"], coordinator.snapshot())
