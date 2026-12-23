"""Whisky-Buddy local archive integration."""

from pathlib import Path

from homeassistant.components import frontend
from homeassistant.components.http import StaticPathConfig
from homeassistant.const import CONF_HOST, Platform
from homeassistant.exceptions import ConfigEntryError
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.storage import Store

from .api import WhiskyClient
from .archive import Archive
from .const import DOMAIN, STORE_VERSION, VERSION
from .coordinator import WhiskyCoordinator
from .model import InvalidData
from .storage import VerifiedStorage
from .websocket import async_register_commands

CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)
PLATFORMS = [Platform.SENSOR, Platform.BINARY_SENSOR, Platform.BUTTON]


async def async_setup(hass, config):
    """Register code assets only; never expose storage as a static directory."""
    await hass.http.async_register_static_paths([
        StaticPathConfig("/whisky_buddy/frontend", str(Path(__file__).parent / "frontend"), False),
    ])
    frontend.add_extra_js_url(hass, f"/whisky_buddy/frontend/whisky-buddy-card.js?v={VERSION}")
    async_register_commands(hass)
    return True


async def async_setup_entry(hass, entry):
    store = Store(
        hass, STORE_VERSION, f"{DOMAIN}.{entry.entry_id}.archive", private=True,
        atomic_writes=True, serialize_in_event_loop=False,
    )
    archive = Archive(VerifiedStorage(store, hass.async_add_executor_job), hass.async_add_executor_job)
    try:
        await archive.load()
    except (InvalidData, OSError, ValueError) as err:
        raise ConfigEntryError("Whisky-Buddy-Archiv nicht lesbar; vorhandene Datei nicht überschrieben.") from err
    coordinator = WhiskyCoordinator(
        hass, entry, WhiskyClient(async_get_clientsession(hass), entry.data[CONF_HOST]), archive,
    )
    entry.runtime_data = coordinator
    # Offline startup must still load the archived samples and all archive sensors.
    await coordinator.async_config_entry_first_refresh()
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    entry.async_on_unload(entry.add_update_listener(_async_options_updated))
    # Keep polling even if the user disables all entities; archival is the core task.
    entry.async_on_unload(coordinator.async_add_listener(lambda: None))
    return True


async def _async_options_updated(hass, entry):
    await hass.config_entries.async_reload(entry.entry_id)


async def async_unload_entry(hass, entry):
    return await hass.config_entries.async_unload_platforms(entry, PLATFORMS)

# Deliberately no async_remove_entry: uninstalling must not silently erase backups.
