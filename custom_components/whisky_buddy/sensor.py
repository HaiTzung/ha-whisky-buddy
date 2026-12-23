"""Compact archive metrics; full samples never enter the state machine."""

from datetime import datetime, timezone

from homeassistant.components.sensor import SensorDeviceClass, SensorEntity
from homeassistant.util import dt as dt_util

from .entity import WhiskyEntity
from .model import metrics

SENSORS = {
    "samples_total": "Archivierte Proben",
    "samples_device": "Proben auf dem Buddy",
    "tastings_total": "Verkostungen gesamt",
    "tastings_year": "Verkostungen dieses Jahr",
    "tastings_month": "Verkostungen diesen Monat",
    "tastings_today": "Verkostungen heute",
    "samples_undated": "Proben ohne Datum",
    "samples_water": "Proben mit Wasserexperiment",
    "conflicts": "Archivkonflikte",
    "last_tasting": "Letzte Verkostung",
    "last_backup": "Letzte erfolgreiche Sicherung",
}


async def async_setup_entry(hass, entry, async_add_entities):
    async_add_entities(WhiskySensor(entry.runtime_data, key, name) for key, name in SENSORS.items())


class WhiskySensor(WhiskyEntity, SensorEntity):
    def __init__(self, coordinator, key, name):
        super().__init__(coordinator, key, name)
        self.key = key
        self._attr_icon = "mdi:glass-tulip"
        if key in ("last_tasting", "last_backup"):
            self._attr_device_class = SensorDeviceClass.TIMESTAMP

    @property
    def available(self):
        return super().available and (self.key != "samples_device" or self.coordinator.online)

    @property
    def native_value(self):
        value = metrics(self.coordinator.archive.data, self.hass.config.time_zone, dt_util.utcnow())[self.key]
        if self.key in ("last_tasting", "last_backup") and value is not None:
            return datetime.fromtimestamp(value, timezone.utc)
        return value
