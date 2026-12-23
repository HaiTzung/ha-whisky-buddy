"""Validated, lossless archive operations; no Home Assistant dependencies."""

import json
from copy import deepcopy
from datetime import datetime, timezone
from ipaddress import IPv4Address
from uuid import UUID
from zoneinfo import ZoneInfo


class InvalidData(ValueError):
    """An export or stored archive cannot safely be processed."""


def validate_host(value):
    """Accept a literal unicast IPv4 address, never URLs or hostnames."""
    try:
        address = IPv4Address(value.strip())
    except (ValueError, AttributeError) as err:
        raise InvalidData("Bitte eine IPv4-Adresse ohne http:// oder Port eingeben.") from err
    if address.is_unspecified or address.is_multicast or address.is_loopback or int(address) == 0xFFFFFFFF:
        raise InvalidData("Bitte die lokale IPv4-Adresse des Buddys eingeben.")
    return str(address)


def _integer(value, minimum=0):
    return type(value) is int and value >= minimum


def _timestamp(value):
    if value is None:
        return True
    if not _integer(value, 1):
        return False
    try:
        datetime.fromtimestamp(value, timezone.utc)
    except (ValueError, OverflowError, OSError):
        return False
    return True


def _json(value):
    try:
        json.dumps(value, allow_nan=False)
    except (ValueError, TypeError, OverflowError, RecursionError) as err:
        raise InvalidData("Ungültiger JSON-Inhalt.") from err


def validate_sample(sample):
    """Preserve all fields, including future metadata and explicit zero ratings."""
    if not isinstance(sample, dict):
        raise InvalidData("Probe ist kein Objekt.")
    try:
        identifier = sample["id"]
        if not isinstance(identifier, str) or str(UUID(identifier)) != identifier:
            raise ValueError
    except (KeyError, ValueError, AttributeError) as err:
        raise InvalidData("Probe hat keine gültige UUID.") from err
    if not _integer(sample.get("sample"), 1) or not _integer(sample.get("revision")):
        raise InvalidData("Ungültige Probennummer oder Revision.")
    if "at" not in sample or not _timestamp(sample["at"]):
        raise InvalidData("Ungültiger Erstellungszeitpunkt.")
    for ratings in (sample.get("ratings"), (sample.get("water") or {}).get("ratings") if isinstance(sample.get("water"), dict) else None):
        if ratings is None:
            continue
        if not isinstance(ratings, dict) or any(
            value is not None and (not _integer(value) or value > 5)
            for value in ratings.values()
        ):
            raise InvalidData("Bewertungen müssen null oder ganze Zahlen von 0 bis 5 sein.")
    if not isinstance(sample.get("ratings"), dict):
        raise InvalidData("Bewertungen fehlen.")
    if "water" in sample and sample["water"] is not None:
        water = sample["water"]
        if not isinstance(water, dict) or not isinstance(water.get("ratings"), dict):
            raise InvalidData("Ungültiges Wasserexperiment.")
        drops = water.get("drops")
        if drops is not None and (not _integer(drops) or drops > 100):
            raise InvalidData("Ungültige Tropfenanzahl.")
    _json(sample)
    return deepcopy(sample)


def validate_export(payload):
    """Reject the entire snapshot on error; never partially replace an archive."""
    if not isinstance(payload, dict) or payload.get("format") != "whisky-buddy":
        raise InvalidData("Kein Whisky-Buddy-Export.")
    if type(payload.get("schema")) is not int or payload["schema"] != 1:
        raise InvalidData("Nicht unterstützte Export-Version.")
    if not isinstance(payload.get("samples"), list):
        raise InvalidData("Probenliste fehlt.")
    if not _timestamp(payload.get("exported_at")):
        raise InvalidData("Ungültiger Exportzeitpunkt.")
    seen = set()
    for sample in payload["samples"]:
        identifier = validate_sample(sample)["id"]
        if identifier in seen:
            raise InvalidData("Doppelte UUID im Export.")
        seen.add(identifier)
    _json(payload)
    return deepcopy(payload)


def empty_archive():
    return {"schema": 1, "records": {}, "last_export": None, "last_success": None}


def validate_archive(archive):
    """Do not silently reset damaged storage."""
    if not isinstance(archive, dict) or type(archive.get("schema")) is not int or archive["schema"] != 1:
        raise InvalidData("Nicht unterstützte Archiv-Version.")
    if not isinstance(archive.get("records"), dict):
        raise InvalidData("Ungültiges Archiv.")
    if not _timestamp(archive.get("last_success")):
        raise InvalidData("Ungültiger Sicherungszeitpunkt.")
    for identifier, record in archive["records"].items():
        if not isinstance(record, dict) or validate_sample(record.get("sample"))["id"] != identifier:
            raise InvalidData("Ungültiger Archiveintrag.")
        for key in ("first_seen", "last_seen", "changed_seen"):
            if not _timestamp(record.get(key)):
                raise InvalidData("Ungültiger Archivzeitpunkt.")
        for key in ("history", "conflicts"):
            if not isinstance(record.get(key), list):
                raise InvalidData("Ungültige Archivhistorie.")
            for item in record[key]:
                if not isinstance(item, dict) or not _timestamp(item.get("observed_at")) or validate_sample(item.get("sample"))["id"] != identifier:
                    raise InvalidData("Ungültige Archivhistorie.")
    if archive.get("last_export") is not None:
        validate_export(archive["last_export"])
    _json(archive)
    return deepcopy(archive)


def merge_export(archive, payload, observed_at):
    """Produce a candidate; caller must persist it before committing in memory."""
    payload = validate_export(payload)
    if not _timestamp(observed_at) or observed_at is None:
        raise InvalidData("Ungültiger Abrufzeitpunkt.")
    result = deepcopy(archive)
    for sample in payload["samples"]:
        identifier = sample["id"]
        record = result["records"].get(identifier)
        if record is None:
            result["records"][identifier] = {
                "sample": sample, "first_seen": observed_at, "last_seen": observed_at,
                "changed_seen": None, "history": [], "conflicts": [],
            }
            continue
        record["last_seen"] = observed_at
        current = record["sample"]
        if sample == current:
            continue
        # UUID and original creation date/number are identity, even on a higher revision.
        identity_changed = any(sample[key] != current[key] for key in ("at", "sample"))
        if sample["revision"] > current["revision"] and not identity_changed:
            record["history"].append({"sample": current, "observed_at": observed_at})
            record["sample"] = sample
            record["changed_seen"] = observed_at
        elif sample["revision"] == current["revision"] or identity_changed:
            if not any(item["sample"] == sample for item in record["conflicts"]):
                record["conflicts"].append({"sample": sample, "observed_at": observed_at})
        # Lower revisions are ignored; a restored device must not roll the archive back.
    # Unfinished input is not a backup record, including inside the saved snapshot.
    payload["draft"] = None
    result["last_export"] = payload
    result["last_success"] = observed_at
    return result


def creation_day(sample, time_zone):
    if sample["at"] is None:
        return None
    return datetime.fromtimestamp(sample["at"], ZoneInfo(time_zone)).date().isoformat()


def metrics(archive, time_zone, now):
    """Recalculate calendar counts even when no new device data arrives."""
    samples = [record["sample"] for record in archive["records"].values()]
    today = now.astimezone(ZoneInfo(time_zone)).date().isoformat()
    days = {day for sample in samples if (day := creation_day(sample, time_zone)) is not None}
    dated = [sample["at"] for sample in samples if sample["at"] is not None]
    return {
        "samples_total": len(samples), "tastings_total": len(days),
        "tastings_year": sum(day[:4] == today[:4] for day in days),
        "tastings_month": sum(day[:7] == today[:7] for day in days),
        "tastings_today": int(today in days),
        "samples_undated": sum(sample["at"] is None for sample in samples),
        "samples_water": sum(isinstance(sample.get("water"), dict) for sample in samples),
        "samples_device": len(archive["last_export"]["samples"]) if archive["last_export"] is not None else None,
        "last_tasting": max(dated) if dated else None,
        "last_backup": archive["last_success"],
        "conflicts": sum(len(record["conflicts"]) for record in archive["records"].values()),
    }


def archive_page(archive, time_zone, search="", water_only=False, offset=0, limit=50, latest_tasting=False):
    """Return only one sorted page, not the entire archive as entity attributes."""
    present = {sample["id"] for sample in (archive["last_export"] or {}).get("samples", [])}
    query = search.casefold().strip()
    days = [creation_day(record["sample"], time_zone) for record in archive["records"].values() if record["sample"]["at"] is not None] if latest_tasting else []
    tasting_day = max(days) if latest_tasting and days else None
    rows = []
    for identifier, record in archive["records"].items():
        sample = record["sample"]
        if latest_tasting and (tasting_day is None or creation_day(sample, time_zone) != tasting_day):
            continue
        if water_only and not isinstance(sample.get("water"), dict):
            continue
        if query and query not in json.dumps(sample, ensure_ascii=False).casefold():
            continue
        rows.append({
            "sample": deepcopy(sample), "creation_day": creation_day(sample, time_zone),
            "present_in_last_export": identifier in present,
            "changed_seen": record["changed_seen"], "history_count": len(record["history"]),
            "conflict_count": len(record["conflicts"]),
        })
    rows.sort(key=lambda row: (row["sample"]["at"] is not None, row["sample"]["at"] or 0, row["sample"]["sample"], row["sample"]["id"]), reverse=True)
    return {"items": rows[offset:offset + limit], "total": len(rows), "offset": offset, "tasting_day": tasting_day}
