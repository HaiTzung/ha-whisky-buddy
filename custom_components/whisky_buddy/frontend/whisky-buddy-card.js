import { CATEGORIES, dayLabel, groups, rating, timestamp, title } from "./helpers.js";

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = String(text);
  if (className) node.className = className;
  return node;
}

export class WhiskyBuddyCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._offset = 0;
    this._request = 0;
    this._expanded = new Set();
  }

  setConfig(config) {
    if (config.entry_id !== undefined && typeof config.entry_id !== "string") {
      throw new Error("entry_id muss eine Zeichenkette sein.");
    }
    this._config = config;
    this._entry = config.entry_id || null;
    this._offset = 0;
    this._build();
    if (this._hass) void this._initialize();
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (first && this._config) void this._initialize();
  }

  connectedCallback() {
    clearInterval(this._timer);
    this._timer = setInterval(() => {
      if (this._hass && this._entry) void this._load();
    }, 30000);
    if (this._hass && this._config) void this._initialize();
  }

  disconnectedCallback() {
    clearInterval(this._timer);
    clearTimeout(this._searchTimer);
    this._request++;
  }

  getCardSize() { return 8; }
  static getStubConfig() { return { type: "custom:whisky-buddy-card" }; }

  _build() {
    this.shadowRoot.replaceChildren();
    const style = element("style", `
      ha-card { padding: 16px; }
      h2 { margin-top: 0; } h3 { margin-bottom: 8px; }
      .toolbar { display:flex; gap:8px; flex-wrap:wrap; align-items:center; }
      input, select, button { font:inherit; color:var(--primary-text-color); background:var(--card-background-color); padding:8px; border:1px solid var(--divider-color); border-radius:6px; }
      input[type=search] { flex:1; min-width:130px; } button { cursor:pointer; }
      button:disabled { opacity:.5; cursor:default; }
      .muted { color:var(--secondary-text-color); font-size:.9em; }
      .error { color:var(--error-color, #c62828); }
      .metrics { display:flex; gap:12px; flex-wrap:wrap; margin:12px 0; }
      details { border-top:1px solid var(--divider-color); padding:12px 0; }
      summary { cursor:pointer; font-weight:600; }
      p { white-space:pre-wrap; overflow-wrap:anywhere; }
      table { width:100%; border-collapse:collapse; margin:12px 0; }
      th, td { text-align:left; padding:6px; border-bottom:1px solid var(--divider-color); }
      .pagination { display:flex; justify-content:space-between; align-items:center; margin-top:12px; }
    `);
    const card = element("ha-card");
    card.append(element("h2", this._config.title || "Whisky-Buddy"));
    this._select = element("select");
    this._select.setAttribute("aria-label", "Whisky-Buddy auswählen");
    this._select.addEventListener("change", () => {
      this._entry = this._select.value;
      this._offset = 0;
      this._expanded.clear();
      void this._load();
    });
    this._search = element("input");
    this._search.type = "search";
    this._search.placeholder = "Proben durchsuchen …";
    this._search.maxLength = 200;
    this._search.setAttribute("aria-label", "Proben durchsuchen");
    this._search.addEventListener("input", () => {
      clearTimeout(this._searchTimer);
      this._request++; // Invalidate an already pending response for an old query.
      this._searchTimer = setTimeout(() => { this._offset = 0; void this._load(); }, 300);
    });
    this._water = element("input");
    this._water.type = "checkbox";
    this._water.addEventListener("change", () => { this._offset = 0; void this._load(); });
    const waterLabel = element("label");
    waterLabel.append(this._water, document.createTextNode(" Mit Wasser"));
    const sync = element("button", "Jetzt sichern");
    sync.addEventListener("click", async () => {
      if (!this._entry) return;
      sync.disabled = true;
      try {
        await this._hass.callWS({ type: "whisky_buddy/sync", entry_id: this._entry });
        await this._load();
      } catch (error) { this._showError(error); }
      finally { sync.disabled = false; }
    });
    const download = element("button", "Archiv herunterladen");
    download.addEventListener("click", () => void this._download());
    const toolbar = element("div", undefined, "toolbar");
    toolbar.append(this._select, this._search, waterLabel, sync, download);
    this._status = element("p", "Archiv wird geladen …", "muted");
    this._error = element("p", "", "error");
    this._error.setAttribute("role", "alert");
    this._metrics = element("div", undefined, "metrics");
    this._list = element("div");
    this._previous = element("button", "Zurück");
    this._previous.addEventListener("click", () => { this._offset = Math.max(0, this._offset - 50); void this._load(); });
    this._next = element("button", "Weiter");
    this._next.addEventListener("click", () => { this._offset += 50; void this._load(); });
    this._page = element("span", "", "muted");
    const pagination = element("div", undefined, "pagination");
    pagination.append(this._previous, this._page, this._next);
    card.append(toolbar, this._status, this._error, this._metrics, this._list, pagination);
    this.shadowRoot.append(style, card);
  }

  async _initialize() {
    const request = ++this._request;
    try {
      const entries = await this._hass.callWS({ type: "whisky_buddy/entries" });
      if (request !== this._request) return;
      this._select.replaceChildren();
      for (const entry of entries) {
        const option = element("option", entry.title);
        option.value = entry.entry_id;
        this._select.append(option);
      }
      if (!this._entry) this._entry = entries[0]?.entry_id;
      this._select.value = this._entry || "";
      if (!this._entry || !entries.some(entry => entry.entry_id === this._entry)) {
        throw new Error("Bitte zuerst die Whisky-Buddy-Integration einrichten und gegebenenfalls entry_id prüfen.");
      }
      await this._load();
    } catch (error) { if (request === this._request) this._showError(error); }
  }

  async _load() {
    if (!this._entry) return;
    const request = ++this._request;
    try {
      const result = await this._hass.callWS({
        type: "whisky_buddy/archive", entry_id: this._entry,
        search: this._search.value || "", water_only: this._water.checked,
        offset: this._offset, limit: 50,
      });
      if (request !== this._request) return;
      this._error.textContent = "";
      this._render(result);
    } catch (error) { if (request === this._request) this._showError(error); }
  }

  _showError(error) {
    this._error.textContent = error.message || String(error);
  }

  _render(result) {
    const m = result.metrics;
    this._status.textContent = `${result.online ? "Buddy erreichbar" : "Buddy offline oder Sicherung fehlgeschlagen — Archiv bleibt verfügbar"} · Letzte Sicherung: ${timestamp(m.last_backup, result.time_zone)}`;
    if (result.error) this._error.textContent = result.error;
    this._metrics.replaceChildren();
    for (const [key, label] of [["samples_total", "Proben"], ["tastings_total", "Verkostungen"], ["tastings_month", "Diesen Monat"], ["tastings_year", "Dieses Jahr"]]) {
      this._metrics.append(element("span", `${label}: ${m[key]}`));
    }
    this._list.replaceChildren();
    if (!result.items.length) this._list.append(element("p", "Keine passenden Proben im Archiv."));
    for (const [day, rows] of groups(result.items)) {
      this._list.append(element("h3", dayLabel(day)));
      for (const row of rows) this._list.append(this._sample(row, result.time_zone));
    }
    this._previous.disabled = result.offset === 0;
    this._next.disabled = result.offset + result.items.length >= result.total;
    this._page.textContent = result.total ? `${result.offset + 1}–${result.offset + result.items.length} von ${result.total}` : "0 Proben";
  }

  _sample(row, timeZone) {
    const s = row.sample;
    const details = element("details");
    details.open = this._expanded.has(s.id);
    details.addEventListener("toggle", () => {
      if (!details.isConnected) return;
      if (details.open) this._expanded.add(s.id); else this._expanded.delete(s.id);
    });
    details.append(element("summary", title(s)));
    details.append(element("p", `${s.origin || "Herkunft unbekannt"} · ${s.abv == null ? "ABV unbekannt" : `${s.abv} % vol`} · ${s.age == null ? "Alter unbekannt / NAS" : `${s.age} Jahre`}`));
    details.append(element("p", `Erstellt: ${timestamp(s.at, timeZone)} · Probe ${s.sample} · Revision ${s.revision}`, "muted"));
    if (!row.present_in_last_export) details.append(element("p", "Nur im HA-Archiv — nicht im letzten Geräteexport enthalten.", "muted"));
    if (row.changed_seen) details.append(element("p", `Änderung erkannt am ${timestamp(row.changed_seen, timeZone)} · ${row.history_count} frühere Fassungen`, "muted"));
    if (row.conflict_count) details.append(element("p", `${row.conflict_count} Konflikte — aktuelle Archivfassung wurde geschützt. Details im Archivdownload.`, "error"));
    const table = element("table");
    const head = element("tr");
    head.append(element("th", "Kategorie"), element("th", "Pur"));
    if (s.water) head.append(element("th", "Mit Wasser"));
    table.append(head);
    const keys = new Set([...Object.keys(CATEGORIES), ...Object.keys(s.ratings || {}), ...Object.keys(s.water?.ratings || {})]);
    for (const key of keys) {
      const tr = element("tr");
      tr.append(element("td", CATEGORIES[key] || key), element("td", rating(s.ratings?.[key])));
      if (s.water) tr.append(element("td", rating(s.water.ratings?.[key])));
      table.append(tr);
    }
    details.append(table);
    if (s.notes) details.append(element("p", s.notes));
    if (s.water) {
      details.append(element("p", `Wasser: ${s.water.drops == null ? "Tropfen nicht angegeben" : `${s.water.drops} Tropfen`}`));
      if (s.water.notes) details.append(element("p", s.water.notes));
    }
    details.append(element("p", `UUID: ${s.id}`, "muted"));
    const raw = element("details");
    raw.append(element("summary", "Alle gespeicherten Felder"), element("p", JSON.stringify(s, null, 2), "muted"));
    details.append(raw);
    return details;
  }

  async _download() {
    if (!this._entry) return;
    try {
      const data = await this._hass.callWS({ type: "whisky_buddy/export", entry_id: this._entry });
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
      const link = element("a");
      link.href = url;
      link.download = `whisky-buddy-archiv-${this._entry}.json`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) { this._showError(error); }
  }
}

if (!customElements.get("whisky-buddy-card")) customElements.define("whisky-buddy-card", WhiskyBuddyCard);
window.customCards = window.customCards || [];
if (!window.customCards.some(card => card.type === "whisky-buddy-card")) {
  window.customCards.push({ type: "whisky-buddy-card", name: "Whisky-Buddy", description: "Gesicherte Proben und Verkostungen", preview: false });
}
