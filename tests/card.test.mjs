import assert from "node:assert/strict";
import { test } from "node:test";
import { CATEGORIES, dayLabel, groups, rating, timestamp, title } from "../custom_components/whisky_buddy/frontend/helpers.js";

test("Name zuerst, sonst Probennummer", () => {
  assert.equal(title({ name: " Süßer Whisky ", sample: 4 }), "Süßer Whisky");
  assert.equal(title({ name: "  ", sample: 4 }), "Probe 4");
  assert.equal(title({ sample: 4 }), "Probe 4");
});

test("Null und bestätigte Null sind unterschiedlich", () => {
  assert.equal(rating(null), "Nicht bewertet");
  assert.equal(rating(undefined), "Nicht bewertet");
  assert.equal(rating(0), "0 / 5");
});

test("Alle sieben Firmware-Kategorien", () => {
  assert.deepEqual(Object.keys(CATEGORIES), ["nose", "taste", "sweetness", "smoke", "spice", "bite", "overall"]);
  assert.equal(CATEGORIES.bite, "Alkoholschärfe");
});

test("Datumsgruppen erhalten die Serverreihenfolge", () => {
  const items = [{ creation_day: "2026-12-22" }, { creation_day: "2026-12-22" }, { creation_day: "2026-12-21" }, { creation_day: null }];
  const result = groups(items);
  assert.deepEqual([...result.keys()], ["2026-12-22", "2026-12-21", null]);
  assert.equal(result.get("2026-12-22").length, 2);
  assert.equal(dayLabel("2026-12-22"), "22.12.2026");
  assert.equal(dayLabel(null), "Datum unbekannt");
});

test("HA-Zeitzone und unbekannter Zeitpunkt", () => {
  assert.equal(timestamp(null, "Europe/Berlin"), "Unbekannt");
  const at = Date.parse("2026-12-21T23:30:00Z") / 1000;
  assert.match(timestamp(at, "Europe/Berlin"), /22\.12\.2026/);
  assert.match(timestamp(at, "UTC"), /21\.12\.2026/);
});
