import asyncio
import importlib
from copy import deepcopy

import pytest

Archive = importlib.import_module("whisky_test.archive").Archive
InvalidData = importlib.import_module("whisky_test.model").InvalidData


class Store:
    def __init__(self):
        self.data = None
        self.fail = False
        self.writes = 0

    async def async_load(self):
        return deepcopy(self.data)

    async def async_save(self, data):
        if self.fail:
            raise OSError("Disk full")
        self.data = deepcopy(data)
        self.writes += 1


class Client:
    def __init__(self, payload):
        self.payload = payload
        self.active = 0
        self.maximum = 0
        self.fail = False

    async def fetch(self):
        self.active += 1
        self.maximum = max(self.active, self.maximum)
        try:
            await asyncio.sleep(0)
            if self.fail:
                raise OSError("Offline")
            return deepcopy(self.payload)
        finally:
            self.active -= 1


async def test_persistence_reload_and_ip_independence(payload):
    store = Store()
    archive = Archive(store)
    await archive.load()
    await archive.synchronize(Client(payload), 100)
    restored = Archive(store)
    await restored.load()
    assert restored.data == archive.data
    empty = {**payload, "samples": []}
    await restored.synchronize(Client(empty), 200)
    assert len(restored.data["records"]) == 1


async def test_failure_does_not_publish_or_replace(payload):
    store = Store()
    archive = Archive(store)
    await archive.synchronize(Client(payload), 100)
    before = deepcopy(archive.data)
    payload["samples"][0]["revision"] = 2
    store.fail = True
    with pytest.raises(OSError):
        await archive.synchronize(Client(payload), 200)
    assert archive.data == before == store.data
    store.fail = False
    client = Client(payload)
    client.fail = True
    with pytest.raises(OSError):
        await archive.synchronize(client, 200)
    assert archive.data == before
    payload["samples"].append({"id": "bad"})
    with pytest.raises(InvalidData):
        await archive.synchronize(Client(payload), 200)
    assert archive.data == before
    assert store.writes == 1


async def test_serializes_poll_and_manual_sync(payload):
    archive = Archive(Store())
    client = Client(payload)
    await asyncio.gather(*(archive.synchronize(client, 100 + i) for i in range(8)))
    assert client.maximum == 1
    assert len(archive.data["records"]) == 1
    assert not next(iter(archive.data["records"].values()))["history"]


async def test_invalid_storage_never_reset():
    store = Store()
    store.data = {"schema": 999}
    with pytest.raises(InvalidData):
        await Archive(store).load()
    assert store.data == {"schema": 999}
    assert store.writes == 0
