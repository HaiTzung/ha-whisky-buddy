"""Manual read-only synchronization."""

from homeassistant.components.button import ButtonEntity
from homeassistant.exceptions import HomeAssistantError

from .entity import WhiskyEntity


async def async_setup_entry(hass, entry, async_add_entities):
    async_add_entities([WhiskySync(entry.runtime_data)])


class WhiskySync(WhiskyEntity, ButtonEntity):
    _attr_icon = "mdi:cloud-sync"

    def __init__(self, coordinator):
        super().__init__(coordinator, "sync", "Jetzt sichern")

    async def async_press(self):
        await self.coordinator.async_refresh()
        if not self.coordinator.online:
            raise HomeAssistantError(self.coordinator.error or "Sicherung fehlgeschlagen.")
