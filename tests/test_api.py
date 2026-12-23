import asyncio
import importlib
import json

import pytest

api = importlib.import_module("whisky_test.api")


class Content:
    def __init__(self, body):
        self.body = body

    async def iter_chunked(self, size):
        for index in range(0, len(self.body), 19):
            yield self.body[index:index + 19]


class Response:
    def __init__(self, body, status=200, content_type="application/json"):
        self.status = status
        self.content_type = content_type
        self.content = Content(body)

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return False


class Session:
    def __init__(self, response):
        self.response = response
        self.call = None

    def get(self, url, **kwargs):
        self.call = (url, kwargs)
        if isinstance(self.response, Exception):
            raise self.response
        return self.response


async def test_http_request(payload):
    session = Session(Response(json.dumps(payload).encode()))
    assert await api.WhiskyClient(session, "192.168.1.10").fetch() == payload
    url, options = session.call
    assert url == "http://192.168.1.10/json"
    assert options["allow_redirects"] is False
    assert options["timeout"].total == 15
    assert "headers" not in options


@pytest.mark.parametrize("status", [301, 403, 404, 500])
async def test_http_errors(status):
    with pytest.raises(api.CannotConnect):
        await api.WhiskyClient(Session(Response(b"{}", status)), "192.168.1.10").fetch()


@pytest.mark.parametrize("body,content_type", [(b"{}", "text/html"), (b"broken", "application/json"), (b"{}", "application/json"), (b"\xff", "application/json")])
async def test_invalid_body(body, content_type):
    with pytest.raises(api.InvalidData):
        await api.WhiskyClient(Session(Response(body, content_type=content_type)), "192.168.1.10").fetch()


async def test_response_size(payload, monkeypatch):
    monkeypatch.setattr(api, "MAX_RESPONSE_BYTES", 20)
    with pytest.raises(api.InvalidData):
        await api.WhiskyClient(Session(Response(json.dumps(payload).encode())), "192.168.1.10").fetch()


async def test_timeout():
    with pytest.raises(api.CannotConnect):
        await api.WhiskyClient(Session(asyncio.TimeoutError()), "192.168.1.10").fetch()
