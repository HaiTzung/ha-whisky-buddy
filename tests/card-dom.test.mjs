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
  setAttribute() {}
  addEventListener(type, listener) { this.listeners[type] = listener; }
  set textContent(text) { this._text = text; this.children = []; }
  get textContent() { return this._text + this.children.map(node => node.textContent).join(" "); }
}

globalThis.HTMLElement = Node;
globalThis.document = { createElement: tag => new Node(tag), createTextNode: text => { const node = new Node("text"); node.textContent = text; return node; } };
globalThis.window = {};
const registered = new Map();
globalThis.customElements = { get: key => registered.get(key), define: (key, value) => registered.set(key, value) };

const { WhiskyBuddyCard } = await import("../custom_components/whisky_buddy/frontend/whisky-buddy-card.js");
const result = {
  online: true, error: null, offset: 0, total: 1, time_zone: "Europe/Berlin",
  metrics: { samples_total: 1, tastings_total: 1, tastings_month: 1, tastings_year: 1, last_backup: null },
  items: [{ creation_day: "2026-12-22", present_in_last_export: true, changed_seen: null, history_count: 0, conflict_count: 0,
    sample: { id: "sample-id", sample: 1, revision: 1, at: null, name: "<script>alert('x')</script>", notes: "Öl & Süße", ratings: { nose: 0, taste: null, bite: 4 }, water: { ratings: { nose: 2 }, drops: 0, notes: "Milder" } } }],
};

function card() {
  const value = new WhiskyBuddyCard();
  value.setConfig({ type: "custom:whisky-buddy-card", entry_id: "entry-1" });
  return value;
}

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
