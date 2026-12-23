"""Packaging checks without installing Home Assistant or calling GitHub."""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_marketplace_metadata_and_layout():
    metadata = json.loads((ROOT / "hacs.json").read_text())
    assert metadata == {
        "name": "Whisky-Buddy",
        "content_in_root": False,
        "homeassistant": "2026.12.1",
    }
    components = ROOT / "custom_components"
    assert [path.name for path in components.iterdir() if path.is_dir() and path.name != "__pycache__"] == ["whisky_buddy"]
    integration = components / "whisky_buddy"
    manifest = json.loads((integration / "manifest.json").read_text())
    assert manifest["domain"] == "whisky_buddy"
    assert manifest["documentation"] == "https://github.com/HaiTzung/ha-whisky-buddy"
    assert manifest["issue_tracker"] == manifest["documentation"] + "/issues"
    assert manifest["codeowners"] == ["@HaiTzung"]
    assert manifest["version"]
    assert (integration / "__init__.py").is_file()
    for filename in ("whisky-buddy-card.js", "helpers.js", "faces.js", "presentation.js", "animation.js"):
        assert (integration / "frontend" / filename).is_file()
