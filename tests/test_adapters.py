"""Adapter unit tests with small explicit HA doubles, NOT HA Core integration tests."""

import importlib
import sys
from datetime import datetime, timezone
from enum import Enum
from functools import wraps
from types import ModuleType, SimpleNamespace

import probatio
import pytest


@pytest.fixture
def ha(monkeypatch):
    def module(name, **values):
        result = ModuleType(name)
        result.__dict__.update(values)
        monkeypatch.setitem(sys.modules, name, result)
        return result

    def callback(function):
        return function

    class ConfigFlow:
        def __init_subclass__(cls, **kwargs):
            super().__init_subclass__()

        def __init__(self):
            self.context = {}

        def _async_current_entries(self):
            return self.hass.entries

        def async_show_form(self, **kwargs):
            return {"type": "form", **kwargs}

        def async_create_entry(self, **kwargs):
            return {"type": "create_entry", **kwargs}

        def async_abort(self, **kwargs):
            return {"type": "abort", **kwargs}

        def _get_reconfigure_entry(self):
            return self.hass.entries[0]

        def async_update_reload_and_abort(self, entry, *, data_updates):
            entry.data.update(data_updates)
            return {"type": "abort", "reason": "reconfigure_successful"}

    class Coordinator:
        def __init__(self, hass, logger, **kwargs):
            self.hass = hass
            self.last_update_success = True

        async def async_refresh(self):
            self.data = await self._async_update_data()

    class State(Enum):
        LOADED = 1
        NOT_LOADED = 2

    def command(schema):
        def decorate(function):
            function.schema = probatio.Schema(schema)
            return function
        return decorate

    def require_admin(function):
        @wraps(function)
        def guarded(hass, connection, msg):
            if not connection.admin:
                connection.send_error(msg["id"], "unauthorized", "Admin required")
                return None
            return function(hass, connection, msg)
        return guarded

    module("homeassistant")
    module("homeassistant.components")
    module("homeassistant.components.frontend", add_extra_js_url=lambda *args: None)
    module("homeassistant.components.http", StaticPathConfig=lambda *args: args)
    ws = module("homeassistant.components.websocket_api", websocket_command=command, require_admin=require_admin, async_response=callback)
    sys.modules["homeassistant.components"].websocket_api = ws
    module("homeassistant.config_entries", ConfigFlow=ConfigFlow, OptionsFlow=ConfigFlow, ConfigEntryState=State)
    module("homeassistant.const", CONF_HOST="host", Platform=SimpleNamespace(SENSOR="sensor", BINARY_SENSOR="binary_sensor", BUTTON="button"))
    module("homeassistant.core", callback=callback)
    module("homeassistant.exceptions", HomeAssistantError=RuntimeError, ConfigEntryError=RuntimeError)
    module("homeassistant.helpers")
    module("homeassistant.helpers.config_validation", config_entry_only_config_schema=lambda *args: None)
    module("homeassistant.helpers.storage", Store=lambda *args, **kwargs: SimpleNamespace(kwargs=kwargs))
    module("homeassistant.helpers.aiohttp_client", async_get_clientsession=lambda hass: hass.session)
    module("homeassistant.helpers.update_coordinator", DataUpdateCoordinator=Coordinator)
    module("homeassistant.util", dt=SimpleNamespace(utcnow=lambda: datetime.now(timezone.utc)))
    for name in ("config_flow", "coordinator", "websocket"):
        monkeypatch.delitem(sys.modules, f"whisky_test.{name}", raising=False)
    return SimpleNamespace(State=State)


async def test_entry_setup_offline_load_and_poll_listener(ha, monkeypatch, payload):
    """Execute the actual setup adapter, substituting only HA facilities."""
    from pathlib import Path

    path = Path(__file__).parents[1] / "custom_components/whisky_buddy/__init__.py"
    spec = importlib.util.spec_from_file_location("whisky_test.setup", path)
    spec.submodule_search_locations = None
    setup = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(setup)
    coordinator_module = importlib.import_module("whisky_test.coordinator")
    model = importlib.import_module("whisky_test.model")
    saved = model.merge_export(model.empty_archive(), payload, 100)
    cleanups = []
    forwarded = []
    storage_options = []

    def store(*args, **kwargs):
        storage_options.append((args, kwargs))
        return SimpleNamespace()

    class Archive:
        data = saved

        async def load(self):
            pass

        async def synchronize(self, client):
            raise coordinator_module.CannotConnect("Offline")

    class Coordinator(coordinator_module.WhiskyCoordinator):
        async def async_config_entry_first_refresh(self):
            self.data = await self._async_update_data()

        def async_add_listener(self, listener):
            return listener

    async def forward(entry, platforms):
        forwarded.extend(platforms)

    async def executor(function, *args):
        return function(*args)

    monkeypatch.setattr(setup, "Archive", lambda *args: Archive())
    monkeypatch.setattr(setup, "Store", store)
    monkeypatch.setattr(setup, "WhiskyCoordinator", Coordinator)
    entry = SimpleNamespace(
        entry_id="stable-id", title="Whisky-Buddy", data={"host": "192.168.1.10"}, options={},
        async_on_unload=cleanups.append, add_update_listener=lambda callback: callback,
    )
    hass = SimpleNamespace(
        session=None, async_add_executor_job=executor,
        config=SimpleNamespace(time_zone="Europe/Berlin"),
        config_entries=SimpleNamespace(async_forward_entry_setups=forward),
    )
    assert await setup.async_setup_entry(hass, entry)
    assert entry.runtime_data.data["metrics"]["samples_total"] == 1
    assert entry.runtime_data.data["online"] is False
    assert forwarded == ["sensor", "binary_sensor", "button"]
    assert len(cleanups) == 2
    assert storage_options[0][0][2] == "whisky_buddy.stable-id.archive"
    assert storage_options[0][1] == {"private": True, "atomic_writes": True, "serialize_in_event_loop": False}
    assert not hasattr(setup, "async_remove_entry")


@pytest.mark.parametrize("failure,key", [(None, None), ("offline", "cannot_connect"), ("invalid", "invalid_data")])
async def test_config_flow(ha, monkeypatch, failure, key):
    flow_module = importlib.import_module("whisky_test.config_flow")

    async def fetch(self):
        if failure == "offline":
            raise flow_module.CannotConnect()
        if failure == "invalid":
            raise flow_module.InvalidData()
        return {}

    monkeypatch.setattr(flow_module.WhiskyClient, "fetch", fetch)
    flow = flow_module.WhiskyConfigFlow()
    flow.hass = SimpleNamespace(entries=[], session=None)
    form = await flow.async_step_user()
    assert form["type"] == "form"
    assert form["data_schema"]({"host": "192.168.1.10"}) == {"host": "192.168.1.10"}
    result = await flow.async_step_user({"host": "192.168.1.10"})
    if key:
        assert result["errors"]["base"] == key
    else:
        assert result["data"] == {"host": "192.168.1.10"}
        assert result["type"] == "create_entry"


async def test_duplicate_and_reconfigure(ha, monkeypatch):
    flow_module = importlib.import_module("whisky_test.config_flow")

    async def fetch(self):
        return {}

    monkeypatch.setattr(flow_module.WhiskyClient, "fetch", fetch)
    entry = SimpleNamespace(entry_id="stable-id", data={"host": "192.168.1.10"})
    flow = flow_module.WhiskyConfigFlow()
    flow.hass = SimpleNamespace(entries=[entry], session=None)
    assert (await flow.async_step_user({"host": "192.168.1.10"}))["reason"] == "already_configured"
    flow.context = {"entry_id": "stable-id"}
    assert (await flow.async_step_reconfigure({"host": "192.168.1.11"}))["reason"] == "reconfigure_successful"
    assert entry.entry_id == "stable-id"
    assert entry.data["host"] == "192.168.1.11"


async def test_options_schema(ha):
    options = importlib.import_module("whisky_test.config_flow").WhiskyOptionsFlow()
    options.config_entry = SimpleNamespace(options={})
    schema = (await options.async_step_init())["data_schema"]
    assert schema({})["scan_interval"] == 60
    for value in (0, 29, 3601):
        with pytest.raises(probatio.Invalid):
            schema({"scan_interval": value})
    assert (await options.async_step_init({"scan_interval": 30}))["data"] == {"scan_interval": 30}


async def test_coordinator_offline_archive_and_recovery(ha, payload):
    model = importlib.import_module("whisky_test.model")
    coordinator_module = importlib.import_module("whisky_test.coordinator")

    class Archive:
        data = model.merge_export(model.empty_archive(), payload, 100)
        fail = True

        async def synchronize(self, client):
            if self.fail:
                raise coordinator_module.CannotConnect("Offline")

    archive = Archive()
    coordinator = coordinator_module.WhiskyCoordinator(
        SimpleNamespace(config=SimpleNamespace(time_zone="Europe/Berlin")),
        SimpleNamespace(entry_id="stable-id", options={}), SimpleNamespace(host="192.168.1.10"), archive,
    )
    offline = await coordinator._async_update_data()
    assert offline["online"] is False
    assert offline["metrics"]["samples_total"] == 1
    assert offline["metrics"]["last_backup"] == 100
    assert offline["website_url"] == "http://192.168.1.10/"
    archive.fail = False
    online = await coordinator._async_update_data()
    assert online["online"] is True and online["error"] is None
    coordinator.client.host = "192.168.1.11"
    assert coordinator.snapshot()["website_url"] == "http://192.168.1.11/"


class Connection:
    def __init__(self, admin=True):
        self.admin = admin
        self.result = None
        self.error = None

    def send_result(self, identifier, result):
        self.result = result

    def send_error(self, identifier, code, message):
        self.error = code


def test_entries_return_website_metadata_only_to_admins(ha):
    ws = importlib.import_module("whisky_test.websocket")
    entries = [
        SimpleNamespace(entry_id="one", title="Buddy", state=ha.State.LOADED, data={"host": "192.168.1.10"}),
        SimpleNamespace(entry_id="two", title="Other", state=ha.State.NOT_LOADED, data={"host": "192.168.1.11"}),
    ]
    hass = SimpleNamespace(config_entries=SimpleNamespace(async_entries=lambda domain: entries))
    connection = Connection()
    ws.entries(hass, connection, {"id": 1})
    assert connection.result == [{"entry_id": "one", "title": "Buddy", "website_url": "http://192.168.1.10/"}]
    denied = Connection(False)
    ws.entries(hass, denied, {"id": 2})
    assert denied.error == "unauthorized" and denied.result is None


def test_websocket_guards_and_page(ha, payload):
    ws = importlib.import_module("whisky_test.websocket")
    model = importlib.import_module("whisky_test.model")
    archive = model.merge_export(model.empty_archive(), payload, 100)
    entry = SimpleNamespace(domain="whisky_buddy", state=ha.State.LOADED)
    entry.runtime_data = SimpleNamespace(archive=SimpleNamespace(data=archive), snapshot=lambda: {"online": False})
    hass = SimpleNamespace(config=SimpleNamespace(time_zone="UTC"), config_entries=SimpleNamespace(async_get_entry=lambda identifier: entry))
    msg = {"id": 1, **ws.archive.schema({"type": "whisky_buddy/archive", "entry_id": "stable-id"})}
    denied = Connection(False)
    ws.archive(hass, denied, msg)
    assert denied.error == "unauthorized" and denied.result is None
    connection = Connection()
    ws.archive(hass, connection, msg)
    assert connection.result["total"] == 1
    assert connection.result["online"] is False
    latest_msg = {"id": 2, **ws.archive.schema({"type": "whisky_buddy/archive", "entry_id": "stable-id", "latest_tasting": True})}
    ws.archive(hass, connection, latest_msg)
    assert connection.result["tasting_day"] is not None
    assert connection.result["total"] == 1
    denied_latest = Connection(False)
    ws.archive(hass, denied_latest, latest_msg)
    assert denied_latest.error == "unauthorized"
    entry.domain = "other"
    ws.archive(hass, connection, msg)
    assert connection.error == "not_found"
    with pytest.raises(probatio.Invalid):
        ws.archive.schema({"type": "whisky_buddy/archive", "entry_id": "id", "limit": 101})


def test_websocket_export_is_copy_and_unloaded_rejected(ha, payload):
    ws = importlib.import_module("whisky_test.websocket")
    model = importlib.import_module("whisky_test.model")
    archive = model.merge_export(model.empty_archive(), payload, 100)
    entry = SimpleNamespace(domain="whisky_buddy", state=ha.State.LOADED, runtime_data=SimpleNamespace(archive=SimpleNamespace(data=archive)))
    hass = SimpleNamespace(config_entries=SimpleNamespace(async_get_entry=lambda identifier: entry))
    connection = Connection()
    ws.export(hass, connection, {"id": 1, "entry_id": "id"})
    assert connection.result["format"] == "whisky-buddy-ha"
    connection.result["records"].clear()
    assert archive["records"]
    entry.state = ha.State.NOT_LOADED
    ws.export(hass, connection, {"id": 1, "entry_id": "id"})
    assert connection.error == "not_found"
