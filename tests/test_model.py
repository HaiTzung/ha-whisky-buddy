import importlib
from copy import deepcopy
from datetime import datetime, timezone
from uuid import uuid4

import pytest

m = importlib.import_module("whisky_test.model")


def test_lossless_sample(payload):
    payload["samples"][0]["future"] = {"nested": [0, None, "ÄÖÜß"]}
    payload["samples"][0]["water"] = {"ratings": {"nose": 0, "overall": None}, "drops": 0, "notes": "Ölig"}
    copy = m.validate_export(payload)
    assert copy == payload
    assert copy is not payload
    assert copy["samples"][0]["ratings"]["nose"] == 0
    assert copy["samples"][0]["ratings"]["taste"] is None


@pytest.mark.parametrize("host", ["http://192.168.1.10", "192.168.1.10:80", "buddy.local", "::1", "127.0.0.1", "0.0.0.0", "224.0.0.1", "255.255.255.255", "999.1.1.1", ""])
def test_invalid_host(host):
    with pytest.raises(m.InvalidData):
        m.validate_host(host)


def test_host():
    assert m.validate_host(" 192.168.178.187 ") == "192.168.178.187"


@pytest.mark.parametrize("field,value", [("format", "other"), ("schema", 2), ("schema", True), ("samples", None), ("exported_at", True), ("exported_at", -1)])
def test_invalid_export(payload, field, value):
    payload[field] = value
    with pytest.raises(m.InvalidData):
        m.validate_export(payload)


@pytest.mark.parametrize("field,value", [("id", "bad"), ("id", None), ("revision", True), ("revision", -1), ("sample", 0), ("at", "2026-12-22"), ("at", 10**30), ("ratings", []), ("ratings", {"nose": False}), ("ratings", {"nose": 6}), ("ratings", {"nose": 1.5}), ("water", {"ratings": {}, "drops": 101}), ("water", "bad")])
def test_invalid_sample(payload, field, value):
    payload["samples"][0][field] = value
    with pytest.raises(m.InvalidData):
        m.validate_export(payload)


def test_duplicate_and_nonfinite(payload):
    payload["samples"].append(deepcopy(payload["samples"][0]))
    with pytest.raises(m.InvalidData):
        m.validate_export(payload)
    payload["samples"].pop()
    payload["samples"][0]["abv"] = float("nan")
    with pytest.raises(m.InvalidData):
        m.validate_export(payload)


def test_merge_revision_history(payload):
    initial = m.merge_export(m.empty_archive(), payload, 100)
    payload["samples"][0]["revision"] = 2
    payload["samples"][0]["name"] = "Neuer Name"
    payload["samples"][0]["water"] = {"ratings": {"nose": 0}, "drops": None}
    updated = m.merge_export(initial, payload, 200)
    record = next(iter(updated["records"].values()))
    assert record["sample"]["name"] == "Neuer Name"
    assert record["changed_seen"] == 200
    assert record["first_seen"] == 100
    assert record["history"][0]["sample"]["name"] == "Süßer Whisky"
    assert next(iter(initial["records"].values()))["sample"]["revision"] == 1
    repeated = m.merge_export(updated, payload, 300)
    assert len(next(iter(repeated["records"].values()))["history"]) == 1
    assert m.validate_archive(repeated) == repeated


def test_lower_revision_and_conflict(payload):
    original = m.merge_export(m.empty_archive(), payload, 100)
    payload["samples"][0]["name"] = "Konflikt"
    conflicted = m.merge_export(original, payload, 200)
    repeated = m.merge_export(conflicted, payload, 300)
    record = next(iter(repeated["records"].values()))
    assert record["sample"]["name"] == "Süßer Whisky"
    assert len(record["conflicts"]) == 1
    payload["samples"][0]["revision"] = 0
    lower = m.merge_export(original, payload, 400)
    assert next(iter(lower["records"].values()))["sample"]["revision"] == 1


@pytest.mark.parametrize("field,value", [("at", None), ("sample", 9)])
def test_identity_change_is_conflict(payload, field, value):
    original = m.merge_export(m.empty_archive(), payload, 100)
    payload["samples"][0]["revision"] = 2
    payload["samples"][0][field] = value
    merged = m.merge_export(original, payload, 200)
    record = next(iter(merged["records"].values()))
    assert record["sample"][field] == next(iter(original["records"].values()))["sample"][field]
    assert len(record["conflicts"]) == 1


def test_deleted_samples_and_draft_retained_separately(payload):
    original = m.merge_export(m.empty_archive(), payload, 100)
    payload["samples"] = []
    payload["draft"] = {"sample": 2, "ratings": {"nose": 5}}
    merged = m.merge_export(original, payload, 200)
    assert len(merged["records"]) == 1
    assert merged["last_export"]["draft"] is None
    assert payload["draft"] is not None
    assert not m.archive_page(merged, "Europe/Berlin")["items"][0]["present_in_last_export"]


def test_dates_metrics_and_pagination(payload, sample):
    samples = []
    for i, at in enumerate([
        "2026-12-22T18:00:00+00:00", "2026-12-22T19:00:00+00:00",
        "2026-12-21T23:30:00+00:00", "2026-11-01T12:00:00+00:00",
        "2025-12-22T12:00:00+00:00", None,
    ]):
        item = deepcopy(sample)
        item.update(id=str(uuid4()), sample=i + 1, at=int(datetime.fromisoformat(at).timestamp()) if at else None)
        samples.append(item)
    samples[0]["water"] = {"ratings": {"overall": 0}, "drops": 5}
    payload["samples"] = samples
    archive = m.merge_export(m.empty_archive(), payload, 100)
    now = datetime(2026, 12, 22, 20, tzinfo=timezone.utc)
    metrics = m.metrics(archive, "Europe/Berlin", now)
    assert metrics["samples_total"] == 6
    assert metrics["tastings_total"] == 3
    assert metrics["tastings_month"] == 1
    assert metrics["tastings_year"] == 2
    assert metrics["tastings_today"] == 1
    assert metrics["samples_water"] == metrics["samples_undated"] == 1
    assert m.metrics(archive, "Europe/Berlin", datetime(2027, 1, 1, tzinfo=timezone.utc))["tastings_year"] == 0
    assert m.metrics(archive, "UTC", now)["tastings_month"] == 2
    page = m.archive_page(archive, "Europe/Berlin", limit=2)
    assert [row["sample"]["sample"] for row in page["items"]] == [2, 1]
    assert m.archive_page(archive, "Europe/Berlin", offset=5)["items"][0]["creation_day"] is None
    assert m.archive_page(archive, "UTC", water_only=True)["total"] == 1
    assert m.archive_page(archive, "UTC", search="SÜẞER")["total"] == 6
    assert m.archive_page(archive, "UTC", search="missing")["total"] == 0
    latest = m.archive_page(archive, "Europe/Berlin", latest_tasting=True, limit=1)
    assert latest["tasting_day"] == "2026-12-22"
    assert latest["total"] == 3
    assert len(latest["items"]) == 1
    assert m.archive_page(archive, "Europe/Berlin", latest_tasting=True, offset=1)["total"] == 3
    assert m.archive_page(archive, "UTC", latest_tasting=True)["total"] == 2
    assert m.archive_page(archive, "UTC", latest_tasting=True, water_only=True)["total"] == 1


@pytest.mark.parametrize("stored", [{}, {"schema": 2, "records": {}}, {"schema": 1, "records": []}])
def test_corrupt_archive(stored):
    with pytest.raises(m.InvalidData):
        m.validate_archive(stored)


def test_unknown_dates_do_not_invent_tastings(payload):
    payload["samples"][0]["at"] = None
    archive = m.merge_export(m.empty_archive(), payload, 100)
    metrics = m.metrics(archive, "UTC", datetime.now(timezone.utc))
    assert metrics["samples_total"] == 1
    assert metrics["tastings_total"] == 0
    assert metrics["last_tasting"] is None
    assert m.archive_page(archive, "UTC", latest_tasting=True)["items"] == []
    assert m.archive_page(archive, "UTC", latest_tasting=True)["tasting_day"] is None


def test_latest_tasting_does_not_fall_back_after_search(payload, sample):
    older = deepcopy(sample)
    older.update(id=str(uuid4()), sample=2, at=sample["at"] - 86400, name="Nur früher")
    payload["samples"].append(older)
    archive = m.merge_export(m.empty_archive(), payload, 100)
    assert m.archive_page(archive, "UTC", search="Nur früher", latest_tasting=True)["items"] == []
