"""Verify Store writes: HA's Store may log write errors without raising them."""

import json
from pathlib import Path

from .model import InvalidData


class VerifiedStorage:
    """Wrap HA Store without depending on its private implementation methods."""

    def __init__(self, store, executor):
        self.store = store
        self.executor = executor

    def _read(self):
        try:
            with Path(self.store.path).open(encoding="utf-8") as file:
                envelope = json.load(file)
        except FileNotFoundError:
            return None
        except (ValueError, UnicodeError) as err:
            raise InvalidData("Archivdatei enthält ungültiges JSON; Datei unverändert erhalten.") from err
        if (
            not isinstance(envelope, dict)
            or type(envelope.get("version")) is not int
            or envelope["version"] != self.store.version
            or type(envelope.get("minor_version", 1)) is not int
            or envelope.get("minor_version", 1) != 1
            or envelope.get("key") != self.store.key
            or not isinstance(envelope.get("data"), dict)
        ):
            raise InvalidData("Ungültige Archiv-Speicherhülle; Datei unverändert erhalten.")
        return envelope["data"]

    async def async_load(self):
        # Inspect first: Store otherwise renames malformed JSON and returns None.
        expected = await self.executor(self._read)
        if expected is None:
            return None
        loaded = await self.store.async_load()
        if loaded != expected:
            raise InvalidData("Archivdatei und HA-Speicher stimmen nicht überein.")
        return loaded

    async def async_save(self, data):
        await self.store.async_save(data)
        if await self.executor(self._read) != data:
            raise OSError("Archiv konnte nicht vollständig auf Datenträger gesichert werden.")
