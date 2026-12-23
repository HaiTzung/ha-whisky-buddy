"""Shared device identity is the stable config-entry ID, not a mutable IP."""

from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .const import DOMAIN


class WhiskyEntity(CoordinatorEntity):
    _attr_has_entity_name = True

    def __init__(self, coordinator, key, name):
        super().__init__(coordinator)
        self._attr_unique_id = f"{coordinator.entry.entry_id}_{key}"
        self._attr_name = name
        self._attr_device_info = DeviceInfo(
            identifiers={(DOMAIN, coordinator.entry.entry_id)}, name=coordinator.entry.title,
            manufacturer="Whisky-Buddy", model="ESP32-C6-Touch-LCD-1.47",
            configuration_url=f"http://{coordinator.client.host}",
        )

    @property
    def extra_state_attributes(self):
        return {"entry_id": self.coordinator.entry.entry_id}
