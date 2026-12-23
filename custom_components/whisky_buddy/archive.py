"""Serialized, persist-before-publish synchronization with injectable storage."""

import asyncio
from copy import deepcopy
from datetime import datetime, timezone

from .model import empty_archive, merge_export, validate_archive


class Archive:
    def __init__(self, store, executor=asyncio.to_thread):
        self.store = store
        self.executor = executor
        self.data = empty_archive()
        self.lock = asyncio.Lock()

    async def load(self):
        async with self.lock:
            stored = await self.store.async_load()
            self.data = empty_archive() if stored is None else await self.executor(validate_archive, stored)

    async def synchronize(self, client, observed_at=None):
        async with self.lock:
            payload = await client.fetch()
            candidate = await self.executor(
                merge_export,
                self.data, payload,
                observed_at if observed_at is not None else int(datetime.now(timezone.utc).timestamp()),
            )
            await self.store.async_save(candidate)
            self.data = candidate
            return await self.executor(deepcopy, candidate)
