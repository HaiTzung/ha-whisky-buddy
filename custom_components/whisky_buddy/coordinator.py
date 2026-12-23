"""Device polling without hiding the persistent archive when offline."""

import logging
from datetime import timedelta

from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator
from homeassistant.util import dt as dt_util

from .api import CannotConnect
from .const import CONF_INTERVAL, DEFAULT_INTERVAL, DOMAIN
from .model import InvalidData, metrics

LOGGER = logging.getLogger(__name__)


class WhiskyCoordinator(DataUpdateCoordinator):
    def __init__(self, hass, entry, client, archive):
        super().__init__(
            hass, LOGGER, config_entry=entry, name=DOMAIN,
            update_interval=timedelta(seconds=entry.options.get(CONF_INTERVAL, DEFAULT_INTERVAL)),
        )
        self.entry = entry
        self.client = client
        self.archive = archive
        self.online = False
        self.error = None

    def snapshot(self):
        return {
            "online": self.online, "error": self.error,
            "entry_id": self.entry.entry_id, "time_zone": self.hass.config.time_zone,
            "website_url": f"http://{self.client.host}/",
            "metrics": metrics(self.archive.data, self.hass.config.time_zone, dt_util.utcnow()),
        }

    async def _async_update_data(self):
        try:
            await self.archive.synchronize(self.client)
        except (CannotConnect, InvalidData, OSError, HomeAssistantError) as err:
            error = str(err)
            if self.error != error:
                LOGGER.warning("Whisky-Buddy-Sicherung fehlgeschlagen: %s", error)
            self.online = False
            self.error = error
        else:
            if self.error:
                LOGGER.info("Whisky-Buddy-Sicherung wieder erfolgreich")
            self.online = True
            self.error = None
        # This coordinator represents an archive, not just a live device.
        return self.snapshot()
