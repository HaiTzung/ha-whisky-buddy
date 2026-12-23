"""Whether the latest device snapshot was successfully persisted."""

from homeassistant.components.binary_sensor import (
    BinarySensorDeviceClass,
    BinarySensorEntity,
)

from .entity import WhiskyEntity


async def async_setup_entry(hass, entry, async_add_entities):
    async_add_entities([WhiskyConnection(entry.runtime_data)])


class WhiskyConnection(WhiskyEntity, BinarySensorEntity):
    _attr_device_class = BinarySensorDeviceClass.CONNECTIVITY

    def __init__(self, coordinator):
        super().__init__(coordinator, "connection", "Sicherungsverbindung")

    @property
    def is_on(self):
        return self.coordinator.online

    @property
    def extra_state_attributes(self):
        return {**super().extra_state_attributes, "error": self.coordinator.error}
