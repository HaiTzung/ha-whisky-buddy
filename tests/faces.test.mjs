import assert from "node:assert/strict";
import { test } from "node:test";
import { FACE_MOODS, FACE_STYLES, JOKES, faceShapes, jokeForDay, validateFaceConfig } from "../custom_components/whisky_buddy/frontend/faces.js";

test("Alle 24 Gesichtskombinationen bestehen nur aus statischen SVG-Formen", () => {
  for (const style of FACE_STYLES) for (const mood of FACE_MOODS) {
    const shapes = faceShapes(style, mood);
    assert.ok(shapes.length >= 4);
    for (const [tag, attrs] of shapes) {
      assert.ok(["rect", "ellipse", "circle", "path"].includes(tag));
      assert.ok(!Object.keys(attrs).some(key => key.startsWith("on") || key === "href"));
      assert.ok(!Object.values(attrs).some(value => String(value).includes("NaN")));
    }
  }
});

test("Tageswitz ist stabil und verwendet die Buddy-Witze", () => {
  assert.equal(JOKES.length, 12);
  assert.equal(jokeForDay("buddy", "2026-12-23"), jokeForDay("buddy", "2026-12-23"));
  assert.equal(jokeForDay("ignored", "ignored", 0), JOKES[0]);
  assert.equal(jokeForDay("ignored", "ignored", 12), JOKES[0]);
  assert.ok(JOKES.includes(jokeForDay("different", "2027-01-01")));
});

test("Gesichtsoptionen sind validiert", () => {
  for (const config of [{ face_style: "bad" }, { face_mood: "bad" }, { show_joke: "yes" }, { show_face: 1 }, { joke: {} }, { joke_index: -1 }, { joke_index: 1.5 }, { animate_face: "yes" }, { rotate_expressions: 0 }, { rotate_jokes: "yes" }, { rotation_interval: 2 }, { rotation_interval: 301 }, { rotation_interval: Infinity }]) {
    assert.throws(() => validateFaceConfig(config));
  }
  assert.doesNotThrow(() => validateFaceConfig({ face_style: "robot", face_mood: "happy", show_joke: false, joke: "ÄÖÜß", joke_index: 2 }));
});
