import assert from "node:assert/strict";
import { test } from "node:test";
import { DecorationController } from "../custom_components/whisky_buddy/frontend/animation.js";
import { decorationFrame, JOKES } from "../custom_components/whisky_buddy/frontend/faces.js";

function harness(config = {}) {
  const timers = new Map(), docListeners = new Map(), mediaListeners = new Map();
  let nextTimer = 0, observer;
  const document = {
    hidden: false,
    addEventListener: (key, callback) => docListeners.set(key, callback),
    removeEventListener: key => docListeners.delete(key),
  };
  const media = {
    matches: false,
    addEventListener: (key, callback) => mediaListeners.set(key, callback),
    removeEventListener: key => mediaListeners.delete(key),
  };
  class Observer {
    constructor(callback) { this.callback = callback; observer = this; }
    observe(host) { this.host = host; }
    disconnect() { this.disconnected = true; }
  }
  const renders = [];
  const controller = new DecorationController({}, frame => {
    const container = { attrs: {}, setAttribute(key, value) { this.attrs[key] = value; } };
    renders.push({ frame, container });
    return container;
  }, {
    document, matchMedia: () => media, Observer,
    setInterval: (callback, ms) => { const id = ++nextTimer; timers.set(id, { callback, ms }); return id; },
    clearInterval: id => timers.delete(id),
  });
  controller.update(config, "seed", "2026-12-23");
  return {
    controller, renders, timers, document, media, docListeners, mediaListeners,
    visible(value) { observer.callback([{ target: observer.host, isIntersecting: value }]); },
    tick() { for (const timer of [...timers.values()]) timer.callback(); },
  };
}

test("Expression und Witz rotieren standardmäßig alle acht Sekunden", () => {
  const h = harness();
  h.controller.connect();
  assert.equal(h.timers.size, 0); // Wait for intersection information.
  h.visible(true);
  assert.equal([...h.timers.values()][0].ms, 8000);
  const initial = h.renders[0].frame;
  h.tick();
  assert.notEqual(h.renders.at(-1).frame.face_mood, initial.face_mood);
  assert.notEqual(h.renders.at(-1).frame.joke, initial.joke);
  assert.equal(h.renders.at(-1).container.attrs["data-motion"], "running");
});

test("Unsichtbare Karten und versteckte Tabs pausieren ohne Nachhol-Burst", () => {
  const h = harness();
  h.controller.connect(); h.visible(true); h.tick();
  h.visible(false);
  assert.equal(h.timers.size, 0);
  assert.equal(h.renders.at(-1).container.attrs["data-motion"], "paused");
  h.tick();
  assert.equal(h.controller.step, 1);
  h.visible(true); h.tick();
  assert.equal(h.controller.step, 2);
  h.document.hidden = true;
  h.docListeners.get("visibilitychange")();
  assert.equal(h.timers.size, 0);
  h.document.hidden = false;
  h.docListeners.get("visibilitychange")();
  assert.equal(h.timers.size, 1);
  assert.equal(h.controller.step, 2);
});

test("Reduzierte Bewegung stoppt Animation und beide Rotationen", () => {
  const h = harness();
  h.media.matches = true;
  h.controller.connect(); h.visible(true);
  assert.equal(h.timers.size, 0);
  assert.equal(h.renders.at(-1).container.attrs["data-motion"], "paused");
  h.media.matches = false;
  h.mediaListeners.get("change")();
  assert.equal(h.timers.size, 1);
  h.media.matches = true;
  h.mediaListeners.get("change")();
  assert.equal(h.timers.size, 0);
});

test("Polling behält denselben Zeitgeber und Fortschritt", () => {
  const h = harness({ rotation_interval: 12 });
  h.controller.connect(); h.visible(true); h.tick();
  const timer = h.controller.timer, renders = h.renders.length;
  h.controller.update({ rotation_interval: 12 }, "seed", "2026-12-23");
  assert.equal(h.controller.timer, timer);
  assert.equal(h.controller.step, 1);
  assert.equal(h.renders.length, renders);
  assert.equal([...h.timers.values()][0].ms, 12000);
});

test("Verbindung lösen entfernt Zeitgeber, Observer und Listener", () => {
  const h = harness();
  h.controller.connect(); h.visible(true);
  h.controller.disconnect();
  assert.equal(h.timers.size, 0);
  assert.equal(h.docListeners.size, 0);
  assert.equal(h.mediaListeners.size, 0);
  assert.equal(h.controller.observer, null);
  h.controller.connect(); h.visible(true);
  assert.equal(h.timers.size, 1);
});

test("Ein- und Ausschalter sind unabhängig, feste Witze bleiben fest", () => {
  const frame = decorationFrame({ rotate_expressions: false, joke: "Eigener Witz" }, "seed", "day", 5);
  assert.equal(frame.face_mood, "happy");
  assert.equal(frame.joke, "Eigener Witz");
  assert.equal(decorationFrame({ joke_index: 0 }, "seed", "day", 5).joke, JOKES[0]);
  assert.equal(decorationFrame({ rotate_jokes: false }, "seed", "day", 0).joke,
    decorationFrame({ rotate_jokes: false }, "seed", "day", 5).joke);
  for (const config of [
    { show_face: false, show_joke: false },
    { rotate_expressions: false, rotate_jokes: false },
    { show_face: false, joke: "Fix" },
  ]) {
    const h = harness(config);
    h.controller.connect(); h.visible(true);
    assert.equal(h.timers.size, 0);
  }
});

test("Rotation zeigt alle Ausdrücke und Witze ohne sofortige Wiederholung", () => {
  const moods = new Set(), jokes = new Set();
  for (let step = 0; step < 12; step++) {
    const frame = decorationFrame({}, "seed", "day", step);
    moods.add(frame.face_mood); jokes.add(frame.joke);
  }
  assert.equal(moods.size, 6);
  assert.equal(jokes.size, 12);
});

test("Konfigurationswechsel startet neu, ohne doppelte Zeitgeber", () => {
  const h = harness();
  h.controller.connect(); h.visible(true); h.tick();
  h.controller.update({ face_mood: "sleepy", rotation_interval: 5 }, "other-buddy", "2026-12-23");
  assert.equal(h.controller.step, 0);
  assert.equal(h.renders.at(-1).frame.face_mood, "sleepy");
  assert.equal(h.timers.size, 1);
  assert.equal([...h.timers.values()][0].ms, 5000);
  h.controller.invalidate();
  assert.equal(h.timers.size, 0);
  h.controller.update({ face_mood: "sleepy" }, "other-buddy", "2026-12-23");
  assert.equal(h.timers.size, 1);
});

test("Ohne IntersectionObserver funktioniert Sichtbarkeit über den Browser-Tab", () => {
  const timers = new Map();
  const controller = new DecorationController({}, () => ({ setAttribute() {} }), {
    document: { hidden: false }, matchMedia: () => undefined, Observer: undefined,
    setInterval: callback => { timers.set(1, callback); return 1; },
    clearInterval: id => timers.delete(id),
  });
  controller.update({}, "seed", "day");
  controller.connect();
  assert.equal(timers.size, 1);
  controller.disconnect();
  assert.equal(timers.size, 0);
});

test("Native Browser-Zeitgeber werden mit dem korrekten Window-Empfänger aufgerufen", () => {
  const originalSet = globalThis.setInterval, originalClear = globalThis.clearInterval;
  let started = false, cleared = false;
  try {
    globalThis.setInterval = function () { assert.equal(this, globalThis); started = true; return 42; };
    globalThis.clearInterval = function (identifier) { assert.equal(this, globalThis); assert.equal(identifier, 42); cleared = true; };
    const controller = new DecorationController({}, () => ({ setAttribute() {} }), {
      document: { hidden: false }, matchMedia: () => undefined, Observer: undefined,
    });
    controller.update({}, "seed", "day");
    controller.connect();
    controller.disconnect();
    assert.ok(started && cleared);
  } finally {
    globalThis.setInterval = originalSet;
    globalThis.clearInterval = originalClear;
  }
});
