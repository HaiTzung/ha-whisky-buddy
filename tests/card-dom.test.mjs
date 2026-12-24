// A deliberately small DOM double: not a browser or HA frontend installation test.
import assert from "node:assert/strict";
import { test } from "node:test";

class Node {
  constructor(tag = "element") {
    this.tag = tag;
    this.children = [];
    this.listeners = {};
    this.value = "";
    this.checked = false;
    this.isConnected = true;
    this._text = "";
  }
  attachShadow() { this.shadowRoot = new Node("shadow"); }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this._text = ""; this.children = nodes; }
  setAttribute(name, value) { this.attributes ??= {}; this.attributes[name] = value; }
  removeAttribute(name) { if (this.attributes) delete this.attributes[name]; }
  addEventListener(type, listener) { this.listeners[type] = listener; }
  set textContent(text) { this._text = text; this.children = []; }
  get textContent() { return this._text + this.children.map(node => node.textContent).join(" "); }
}

globalThis.HTMLElement = Node;
globalThis.document = { createElement: tag => new Node(tag), createElementNS: (_, tag) => new Node(tag), createTextNode: text => { const node = new Node("text"); node.textContent = text; return node; } };
globalThis.window = {};
const registered = new Map();
globalThis.customElements = { get: key => registered.get(key), define: (key, value) => registered.set(key, value) };

const { WhiskyBuddyCard, WhiskyOverviewCard, WhiskyTastingCard, WhiskyWaterCard, WhiskyFaceCard } = await import("../custom_components/whisky_buddy/frontend/whisky-buddy-card.js");
const result = {
  online: true, error: null, offset: 0, total: 1, time_zone: "Europe/Berlin", website_url: "http://192.168.1.10/",
  metrics: { samples_total: 1, tastings_total: 1, tastings_month: 1, tastings_year: 1, last_backup: null },
  items: [{ creation_day: "2026-12-22", present_in_last_export: true, changed_seen: null, history_count: 0, conflict_count: 0,
    sample: { id: "sample-id", sample: 1, revision: 1, at: null, name: "<script>alert('x')</script>", notes: "Öl & Süße", ratings: { nose: 0, taste: null, bite: 4 }, water: { ratings: { nose: 2 }, drops: 0, notes: "Milder" } } }],
};

function card() {
  const value = new WhiskyBuddyCard();
  value.setConfig({ type: "custom:whisky-buddy-card", entry_id: "entry-1" });
  return value;
}

test("Alle fünf Karten unterstützen beide Farbpresets, Buddy bleibt Standard", () => {
  for (const Card of [WhiskyBuddyCard, WhiskyOverviewCard, WhiskyTastingCard, WhiskyWaterCard, WhiskyFaceCard]) {
    const value = new Card();
    value.setConfig({});
    assert.equal(value.attributes["data-theme"], "buddy");
    value.setConfig({ theme: "default" });
    assert.equal(value.attributes["data-theme"], "default");
    assert.equal(value.shadowRoot.children[1].tag, "ha-card");
    value.setConfig({ theme: "buddy" });
    assert.equal(value.attributes["data-theme"], "buddy");
    assert.throws(() => value.setConfig({ theme: "unknown" }), /buddy oder default/);
  }
});

test("Karte registriert sich und prüft die Konfiguration", () => {
  assert.equal(registered.get("whisky-buddy-card"), WhiskyBuddyCard);
  assert.equal(window.customCards[0].type, "whisky-buddy-card");
  assert.throws(() => new WhiskyBuddyCard().setConfig({ entry_id: 1 }));
});

test("Details, Wasser und importierter Text ohne HTML-Ausführung", () => {
  const value = card();
  value._render(result);
  const text = value._list.textContent;
  assert.match(text, /<script>alert/);
  assert.match(text, /0 \/ 5/);
  assert.match(text, /Nicht bewertet/);
  assert.match(text, /Alkoholschärfe/);
  assert.match(text, /Mit Wasser/);
  assert.match(text, /0 Tropfen/);
  assert.match(text, /Öl & Süße/);
  const tags = node => [node.tag, ...node.children.flatMap(tags)];
  assert.ok(!tags(value._list).includes("script"));
});

test("Offline-Archiv, Konflikte und Suchfeld bleiben erhalten", () => {
  const value = card();
  value._search.value = "Whisky";
  value._expanded.add("sample-id");
  const offline = structuredClone(result);
  offline.online = false;
  offline.error = "Buddy nicht erreichbar";
  offline.items[0].present_in_last_export = false;
  offline.items[0].conflict_count = 1;
  value._render(offline);
  assert.match(value._status.textContent, /offline/);
  assert.match(value._error.textContent, /nicht erreichbar/);
  assert.match(value._list.textContent, /Nur im HA-Archiv/);
  assert.match(value._list.textContent, /Konflikte/);
  assert.equal(value._search.value, "Whisky");
  assert.equal(value._list.children.find(node => node.tag === "details").open, true);
});

test("Lädt nur eine Archivseite über HA, nie direkt vom Buddy", async () => {
  const value = card();
  let request;
  value._hass = { callWS: async msg => { request = msg; return result; } };
  value._search.value = "Süße";
  value._water.checked = true;
  await value._load();
  assert.deepEqual(request, { type: "whisky_buddy/archive", entry_id: "entry-1", search: "Süße", water_only: true, offset: 0, limit: 50 });
  assert.equal(value._previous.disabled, true);
  assert.equal(value._next.disabled, true);
});

test("Verspätete Antworten überschreiben keine neuere Suche", async () => {
  const value = card();
  const resolvers = [];
  value._hass = { callWS: () => new Promise(resolve => resolvers.push(resolve)) };
  const first = value._load();
  const second = value._load();
  const newer = structuredClone(result);
  newer.items[0].sample.name = "Neue Suche";
  resolvers[1](newer);
  await second;
  resolvers[0](result);
  await first;
  assert.match(value._list.textContent, /Neue Suche/);
  assert.doesNotMatch(value._list.textContent, /<script>/);
});

test("Fehler lassen die bereits angezeigten Proben sichtbar", async () => {
  const value = card();
  value._render(result);
  value._hass = { callWS: async () => { throw new Error("HA getrennt"); } };
  await value._load();
  assert.match(value._error.textContent, /HA getrennt/);
  assert.match(value._list.textContent, /Öl & Süße/);
});

test("Fünf getrennte Karten sind registriert", () => {
  assert.equal(window.customCards.length, 5);
  assert.equal(registered.get("whisky-buddy-overview-card"), WhiskyOverviewCard);
  assert.equal(registered.get("whisky-buddy-tasting-card"), WhiskyTastingCard);
  assert.equal(registered.get("whisky-buddy-water-card"), WhiskyWaterCard);
  assert.equal(registered.get("whisky-buddy-face-card"), WhiskyFaceCard);
});

test("Übersicht lädt nur eine Probe und zeigt Metrikkacheln statt Archivliste", async () => {
  const value = new WhiskyOverviewCard();
  value.setConfig({ type: "custom:whisky-buddy-overview-card", entry_id: "entry-1" });
  let message;
  value._hass = { callWS: async msg => { message = msg; return result; } };
  await value._load();
  assert.equal(message.limit, 1);
  assert.equal(value._list.hidden, true);
  assert.equal(value._search.hidden, true);
  assert.equal(value._metrics.children.length, 6);
  assert.match(value._badge.textContent, /Gesichert/);
  assert.ok(value._hero.children[0].children.some(node => node.className === "portrait"));
});

test("Letzte Verkostung fordert den gesamten neuesten datierten Tag an", async () => {
  const value = new WhiskyTastingCard();
  value.setConfig({ entry_id: "entry-1" });
  let message;
  value._hass = { callWS: async msg => { message = msg; return { ...result, tasting_day: "2026-12-22" }; } };
  await value._load();
  assert.equal(message.latest_tasting, true);
  assert.equal(value._metrics.hidden, true);
  assert.match(value._summary.textContent, /22\.12\.2026/);
});

test("Wasserkarte erzwingt Wasserfilter", async () => {
  const value = new WhiskyWaterCard();
  value.setConfig({ entry_id: "entry-1" });
  let message;
  value._hass = { callWS: async msg => { message = msg; return result; } };
  await value._load();
  assert.equal(message.water_only, true);
  assert.match(value._summary.textContent, /Wasserexperimente/);
  assert.match(value._list.textContent, /Mit Wasser/);
});

test("Gesicht bleibt passiv, bei manueller Website ohne API-Zugriff", () => {
  const value = new WhiskyFaceCard();
  value.setConfig({ face_style: "cat", face_mood: "sleepy", joke: "<img onerror=alert(1)> Süße Grüße!", website_url: "http://192.168.1.10/" });
  value.hass = { config: { time_zone: "Europe/Berlin" }, callWS: () => { throw new Error("Kein API-Zugriff erlaubt"); } };
  assert.match(value.shadowRoot.textContent, /Süße Grüße/);
  const nodes = node => [node, ...node.children.flatMap(nodes)];
  const all = nodes(value.shadowRoot);
  assert.ok(!all.some(node => node.tag === "button" || node.tag === "img" || node.listeners.click));
  assert.ok(all.some(node => node.tag === "svg" && node.attributes.role === "img"));
  assert.equal(value._timer, undefined);
});

test("Gesicht und Witz lassen sich unabhängig ausblenden", () => {
  const value = new WhiskyFaceCard();
  value.setConfig({ show_face: false, joke: "Nur Text" });
  const container = value._hero.children[0];
  assert.equal(container.children.length, 1);
  assert.equal(container.children[0].className, "speech");
  value.setConfig({ show_joke: false });
  assert.equal(value._hero.children[0].children.length, 1);
});

test("Rekonfiguration mit gleichen Optionen erzeugt erneut das Gesicht", () => {
  const value = new WhiskyFaceCard();
  value.setConfig({ face_style: "cat" });
  value.setConfig({ face_style: "cat" });
  assert.equal(value._hero.children.length, 1);
  const overview = new WhiskyOverviewCard();
  overview.setConfig({ entry_id: "entry-1" });
  overview._render(result);
  overview.setConfig({ entry_id: "entry-1" });
  overview._render(result);
  assert.equal(overview._hero.children.length, 1);
});

test("Polling ersetzt weder Gesicht noch Witz und setzt Rotation nicht zurück", () => {
  const value = new WhiskyOverviewCard();
  value.setConfig({ entry_id: "entry-1" });
  value._render(result);
  const original = value._hero.children[0];
  value._decoration.step = 3;
  value._render(result);
  assert.equal(value._hero.children[0], original);
  assert.equal(value._decoration.step, 3);
});

test("Bewegung lässt sich deaktivieren, ohne das Gesicht zu entfernen", () => {
  const value = new WhiskyFaceCard();
  value.setConfig({ animate_face: false, rotate_expressions: false, rotate_jokes: false });
  const nodes = node => [node, ...node.children.flatMap(nodes)];
  const svg = nodes(value.shadowRoot).find(node => node.tag === "svg");
  assert.equal(svg.attributes["data-animate"], "false");
  assert.equal(value._decoration.timer, null);
});

test("Alle Datenkarten öffnen die Website des ausgewählten Buddys, auch offline", () => {
  for (const Card of [WhiskyBuddyCard, WhiskyOverviewCard, WhiskyTastingCard, WhiskyWaterCard]) {
    const value = new Card();
    value.setConfig({ entry_id: "entry-1" });
    assert.equal(value._website.attributes["aria-disabled"], "true");
    value._render({ ...result, online: false });
    assert.equal(value._website.attributes.href, "http://192.168.1.10/");
    assert.equal(value._website.attributes.target, "_blank");
    assert.equal(value._website.attributes.rel, "noopener noreferrer");
    value._render({ ...result, website_url: "http://192.168.1.11/" });
    assert.equal(value._website.attributes.href, "http://192.168.1.11/");
  }
});

test("Buddy-Wechsel deaktiviert den alten Website-Link bis zur neuen Antwort", () => {
  const value = card();
  value._render(result);
  value._load = async () => {};
  value._select.value = "entry-2";
  value._select.listeners.change();
  assert.equal(value._website.attributes.href, undefined);
  assert.equal(value._website.attributes["aria-disabled"], "true");
});

test("Gesichtskarte öffnet die konfigurierte Website ohne API-Zugriff", () => {
  const value = new WhiskyFaceCard();
  value.setConfig({ website_url: "http://192.168.178.187" });
  assert.equal(value._website.attributes.href, "http://192.168.178.187/");
  assert.equal(value._website.attributes.target, "_blank");
  value.hass = { callWS: () => { throw new Error("Kein API-Aufruf erlaubt"); } };
  value.setConfig({});
  assert.equal(value._website.attributes.href, undefined);
  assert.equal(value._website.attributes["aria-disabled"], "true");
  for (const website_url of ["javascript:alert(1)", "data:text/html,bad", "http://user:password@192.168.1.10/", "/local/path", 123]) {
    assert.throws(() => value.setConfig({ website_url }));
  }
});

test("Gesichtskarte entdeckt die Website automatisch aus HA, ohne Archivabruf", async () => {
  const value = new WhiskyFaceCard();
  value.setConfig({});
  const calls = [];
  value.hass = { callWS: async msg => { calls.push(msg); return [{ entry_id: "one", website_url: "http://192.168.1.10/" }]; } };
  await Promise.resolve();
  assert.equal(value._website.attributes.href, "http://192.168.1.10/");
  assert.deepEqual(calls, [{ type: "whisky_buddy/entries" }]);
  value.hass = value._hass;
  assert.equal(calls.length, 1); // Ordinary HA state updates do not trigger new requests.
  value._hass.callWS = async () => [{ entry_id: "one", website_url: "http://192.168.1.11/" }];
  await value._resolveWebsite();
  assert.equal(value._website.attributes.href, "http://192.168.1.11/");
});

test("Gesichtskarte berücksichtigt entry_id und die manuelle URL hat Vorrang", async () => {
  const value = new WhiskyFaceCard();
  value.setConfig({ entry_id: "two" });
  let calls = 0;
  value.hass = { callWS: async () => { calls++; return [{ entry_id: "one", website_url: "http://192.168.1.10/" }, { entry_id: "two", website_url: "http://192.168.1.11/" }]; } };
  await Promise.resolve();
  assert.equal(value._website.attributes.href, "http://192.168.1.11/");
  value.setConfig({ entry_id: "two", website_url: "http://192.168.1.12/" });
  value.hass = value._hass;
  assert.equal(value._website.attributes.href, "http://192.168.1.12/");
  assert.equal(calls, 1);
});

test("Fehlende Berechtigung oder unbekannter Buddy lassen das Gesicht sichtbar", async () => {
  const value = new WhiskyFaceCard();
  value.setConfig({});
  value.hass = { callWS: async () => { throw { code: "unauthorized" }; } };
  await Promise.resolve();
  assert.equal(value._websiteDenied, true);
  assert.equal(value._website.attributes["aria-disabled"], "true");
  assert.match(value._website.attributes.title, /Administrator/);
  assert.equal(value._hero.children.length, 1);
  value.setConfig({ entry_id: "missing" });
  value._hass = { callWS: async () => [{ entry_id: "one", website_url: "http://192.168.1.10/" }] };
  await Promise.resolve();
  await value._resolveWebsite();
  assert.equal(value._website.attributes.href, undefined);
});

test("Verspätete automatische Antwort überschreibt keine neue manuelle Adresse", async () => {
  const value = new WhiskyFaceCard();
  value.setConfig({});
  let resolve;
  value.hass = { callWS: () => new Promise(done => { resolve = done; }) };
  value.setConfig({ website_url: "http://192.168.1.12/" });
  resolve([{ entry_id: "one", website_url: "http://192.168.1.10/" }]);
  await Promise.resolve();
  assert.equal(value._website.attributes.href, "http://192.168.1.12/");
});

test("Metadaten aktualisieren sich sichtbar alle 30 Sekunden und werden sauber beendet", async () => {
  const originalSet = globalThis.setInterval, originalClear = globalThis.clearInterval;
  const timers = new Map();
  let nextId = 0;
  try {
    globalThis.setInterval = (callback, interval) => { const id = ++nextId; timers.set(id, { callback, interval }); return id; };
    globalThis.clearInterval = id => timers.delete(id);
    const value = new WhiskyFaceCard();
    value.setConfig({});
    let calls = 0;
    value.hass = { callWS: async () => { calls++; return [{ entry_id: "one", website_url: "http://192.168.1.10/" }]; } };
    await Promise.resolve();
    value.connectedCallback();
    value.connectedCallback();
    assert.equal([...timers.values()].filter(timer => timer.interval === 30000).length, 1);
    const refresh = [...timers.values()].find(timer => timer.interval === 30000);
    value._decoration.visible = false;
    refresh.callback();
    assert.equal(calls, 1);
    value._decoration.visible = true;
    refresh.callback();
    await Promise.resolve();
    assert.equal(calls, 2);
    value.disconnectedCallback();
    assert.equal(timers.size, 0);
  } finally {
    globalThis.setInterval = originalSet;
    globalThis.clearInterval = originalClear;
  }
});
