"""Read-only HTTP client for the literal-IP firmware endpoint."""

import asyncio
import json

import aiohttp

from .const import MAX_RESPONSE_BYTES
from .model import InvalidData, validate_export, validate_host


class CannotConnect(Exception):
    """Device could not be reached or returned an HTTP error."""


class WhiskyClient:
    def __init__(self, session, host):
        self.session = session
        self.host = validate_host(host)

    async def fetch(self):
        """Do not follow redirects or send Origin/write tokens."""
        try:
            async with self.session.get(
                f"http://{self.host}/json", allow_redirects=False,
                timeout=aiohttp.ClientTimeout(total=15),
            ) as response:
                if response.status != 200:
                    raise CannotConnect(f"Buddy antwortet mit HTTP {response.status}.")
                if response.content_type != "application/json":
                    raise InvalidData("Buddy liefert kein application/json.")
                body = bytearray()
                async for chunk in response.content.iter_chunked(65536):
                    body.extend(chunk)
                    if len(body) > MAX_RESPONSE_BYTES:
                        raise InvalidData("JSON-Export überschreitet 16 MiB.")
                try:
                    payload = json.loads(body)
                except (ValueError, UnicodeError, RecursionError) as err:
                    raise InvalidData("JSON-Export ist unlesbar.") from err
                return validate_export(payload)
        except (aiohttp.ClientError, asyncio.TimeoutError) as err:
            raise CannotConnect("Whisky-Buddy nicht erreichbar.") from err
