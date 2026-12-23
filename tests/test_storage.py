"""Exercise real file read-back, including HA-style swallowed write failures."""

import asyncio
import importlib
import json
from copy import deepcopy

import pytest

storage = importlib.import_module("whisky_test.storage")
model = importlib.import_module("whisky_test.model")
Archive = importlib.import_module("whisky_test.archive").Archive


class Store:
    version = 1
    key = "whisky_buddy.test.archive"

    def __init__(self, path):
        self.path = str(path)
        self.fail_silently = False
        self.loads = 0

    async def async_load(self):
        self.loads += 1
        with open(self.path, encoding="utf-8") as file:
            return json.load(file)["data"]

    async def async_save(self, data):
        if self.fail_silently:
            return
        with open(self.path, "w", encoding="utf-8") as file:
            json.dump({"version": self.version, "minor_version": 1, "key": self.key, "data": data}, file)


async def test_save_load_and_silent_failure(tmp_path, payload):
    store = Store(tmp_path / "archive")
    verified = storage.VerifiedStorage(store, asyncio.to_thread)
    assert await verified.async_load() is None
    archive = Archive(verified)

    class Client:
        async def fetch(self):
            return deepcopy(payload)

    await archive.synchronize(Client(), 100)
    assert await verified.async_load() == archive.data
    before = deepcopy(archive.data)
    store.fail_silently = True
    with pytest.raises(OSError):
        await archive.synchronize(Client(), 200)
    assert archive.data == before == await verified.async_load()


async def test_corrupt_json_preserved_before_store_load(tmp_path):
    path = tmp_path / "archive"
    path.write_text("{broken", encoding="utf-8")
    store = Store(path)
    with pytest.raises(ValueError):
        await storage.VerifiedStorage(store, asyncio.to_thread).async_load()
    assert path.read_text() == "{broken"
    assert store.loads == 0


@pytest.mark.parametrize("envelope", [{}, {"version": 2, "key": "whisky_buddy.test.archive", "data": {}}, {"version": 1, "key": "other", "data": {}}, {"version": 1, "key": "whisky_buddy.test.archive", "data": None}])
async def test_invalid_envelopes_never_reset(tmp_path, envelope):
    path = tmp_path / "archive"
    path.write_text(json.dumps(envelope))
    store = Store(path)
    with pytest.raises(model.InvalidData):
        await storage.VerifiedStorage(store, asyncio.to_thread).async_load()
    assert json.loads(path.read_text()) == envelope
    assert store.loads == 0
