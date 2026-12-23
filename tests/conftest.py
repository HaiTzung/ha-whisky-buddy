"""Load the integration's independent modules without importing HA adapters."""

import importlib
import sys
import types
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
package = types.ModuleType("whisky_test")
package.__path__ = [str(ROOT / "custom_components/whisky_buddy")]
sys.modules["whisky_test"] = package
model = importlib.import_module("whisky_test.model")


@pytest.fixture
def sample():
    return {
        "schema": 2, "id": "97ec83ee-0b9c-4ccf-92c0-a2da98e3e435",
        "sample": 1, "revision": 1, "at": 1797890400,
        "name": "Süßer Whisky", "origin": "Schottland", "age": None, "abv": 46,
        "notes": "Öl, Würze und Süße — großartig.",
        "ratings": {"nose": 0, "taste": None, "sweetness": 3, "smoke": 2, "spice": 4, "bite": 1, "overall": 5},
    }


@pytest.fixture
def payload(sample):
    return {"format": "whisky-buddy", "schema": 1, "firmware": "whisky-test", "exported_at": None, "categories": [], "draft": None, "samples": [sample]}
