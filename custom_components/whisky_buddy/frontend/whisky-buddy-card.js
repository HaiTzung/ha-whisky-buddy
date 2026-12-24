import { CATEGORIES, dayLabel, groups, rating, timestamp, title } from "./helpers.js";
import { validateFaceConfig } from "./faces.js";
import { CARD_STYLES, cardTheme, element, hero, metricTile, updateWebsiteLink, websiteLink, websiteUrl } from "./presentation.js";
import { DecorationController } from "./animation.js";

const TITLES = { archive: "Probenarchiv", overview: "Meine Whisky-Runden", tasting: "Letzte Verkostung", water: "Pur & mit Wasser" };
const dailyKey = timeZone => new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date());

export class WhiskyBuddyCard extends HTMLElement {
  get mode() { return "archive"; }

  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._offset = 0;
    this._request = 0;
    this._expanded = new Set();
    this._decoration = new DecorationController(this, config => {
      const container = hero(config, this._decoration.seed, this._decoration.day);
      this._hero.replaceChildren(container);
      return container;
    });
  }

  setConfig(config) {
    if (config.entry_id !== undefined && typeof config.entry_id !== "string") {
      throw new Error("entry_id muss eine Zeichenkette sein.");
    }
    validateFaceConfig(config);
    this.setAttribute("data-theme", cardTheme(config.theme));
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
    this._decoration.connect();
    clearInterval(this._timer);
    this._timer = setInterval(() => {
      if (this._hass && this._entry) void this._load();
    }, 30000);
    if (this._hass && this._config) void this._initialize();
  }

  disconnectedCallback() {
    this._decoration.disconnect();
    clearInterval(this._timer);
    clearTimeout(this._searchTimer);
    this._request++;
  }

  getCardSize() { return this.mode === "overview" ? 5 : 8; }
  static getStubConfig() { return { type: "custom:whisky-buddy-card" }; }

  _build() {
    this._decoration.invalidate();
    this.shadowRoot.replaceChildren();
    const style = element("style", CARD_STYLES);
    const card = element("ha-card");
    const heading = element("div", undefined, "heading");
    const titleBlock = element("div");
    titleBlock.append(element("p", "WHISKY-BUDDY", "eyebrow"), element("h2", this._config.title || TITLES[this.mode]));
    this._badge = element("span", "Archiv", "badge");
    heading.append(titleBlock, this._badge);
    this._hero = element("div");
    this._summary = element("p", "", "muted");
    card.append(heading, this._hero);
    this._select = element("select");
    this._select.setAttribute("aria-label", "Whisky-Buddy auswählen");
    this._select.addEventListener("change", () => {
      this._entry = this._select.value;
      updateWebsiteLink(this._website, null);
      this._offset = 0;
      this._expanded.clear();
      void this._load();
    });
    this._search = element("input");
    this._search.type = "search";
    this._search.placeholder = "Proben durchsuchen …";
    this._search.maxLength = 200;
    this._search.hidden = this.mode === "overview";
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
    waterLabel.hidden = this.mode === "overview" || this.mode === "water";
    const sync = element("button", "Jetzt sichern", "primary");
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
    this._website = websiteLink();
    toolbar.append(this._select, this._search, waterLabel, this._website, sync, download);
    this._status = element("p", "Archiv wird geladen …", "muted");
    this._error = element("p", "", "error");
    this._error.setAttribute("role", "alert");
    this._metrics = element("div", undefined, "metrics");
    this._metrics.hidden = !["archive", "overview"].includes(this.mode);
    this._list = element("div");
    this._list.hidden = this.mode === "overview";
    this._previous = element("button", "Zurück");
    this._previous.addEventListener("click", () => { this._offset = Math.max(0, this._offset - 50); void this._load(); });
    this._next = element("button", "Weiter");
    this._next.addEventListener("click", () => { this._offset += 50; void this._load(); });
    this._page = element("span", "", "muted");
    const pagination = element("div", undefined, "pagination");
    pagination.hidden = this.mode === "overview";
    pagination.append(this._previous, this._page, this._next);
    card.append(this._metrics, this._summary, toolbar, this._status, this._error, this._list, pagination);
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
      this._select.hidden = entries.length < 2;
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
      const message = {
        type: "whisky_buddy/archive", entry_id: this._entry,
        search: this.mode === "overview" ? "" : this._search.value || "",
        water_only: this.mode === "water" || this._water.checked,
        offset: this._offset, limit: this.mode === "overview" ? 1 : 50,
      };
      if (this.mode === "tasting") message.latest_tasting = true;
      const result = await this._hass.callWS(message);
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
    updateWebsiteLink(this._website, result.website_url);
    this._badge.textContent = result.online ? "● Gesichert" : "● Offline-Archiv";
    this._badge.className = `badge ${result.online ? "online" : "offline"}`;
    this._decoration.update({
      ...this._config,
      show_face: this._config.show_face ?? this.mode !== "archive",
      show_joke: this._config.show_joke ?? this.mode !== "archive",
    }, `${this._entry}|${this.mode}`, dailyKey(result.time_zone));
    this._summary.textContent = this.mode === "tasting"
      ? result.tasting_day ? `${dayLabel(result.tasting_day)} · ${result.total} passende Proben dieser Runde` : "Noch keine datierte Verkostung im Archiv."
      : this.mode === "water" ? `${result.total} passende Wasserexperimente · Originalbewertungen bleiben erhalten.` : "";
    this._status.textContent = `${result.online ? "Buddy erreichbar" : "Buddy offline oder Sicherung fehlgeschlagen — Archiv bleibt verfügbar"} · Letzte Sicherung: ${timestamp(m.last_backup, result.time_zone)}`;
    if (result.error) this._error.textContent = result.error;
    this._metrics.replaceChildren();
    for (const [key, label] of [["samples_total", "Proben"], ["tastings_total", "Verkostungen"], ["tastings_month", "Diesen Monat"], ["tastings_year", "Dieses Jahr"]]) {
      this._metrics.append(metricTile(m[key], label));
    }
    if (this.mode === "overview") {
      for (const [key, label] of [["samples_water", "Mit Wasser"], ["samples_undated", "Ohne Datum"]]) this._metrics.append(metricTile(m[key], label));
      this._summary.textContent = `Letzte Verkostung: ${timestamp(m.last_tasting, result.time_zone)}`;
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
    const details = element("details", undefined, "sample");
    details.open = this._expanded.has(s.id);
    details.addEventListener("toggle", () => {
      if (!details.isConnected) return;
      if (details.open) this._expanded.add(s.id); else this._expanded.delete(s.id);
    });
    details.append(element("summary", title(s), "sample-title"));
    details.append(element("p", `${s.origin || "Herkunft unbekannt"} · ${s.abv == null ? "ABV unbekannt" : `${s.abv} % vol`} · ${s.age == null ? "Alter unbekannt / NAS" : `${s.age} Jahre`}`, "sample-meta"));
    details.append(element("p", `Erstellt: ${timestamp(s.at, timeZone)} · Probe ${s.sample} · Revision ${s.revision}`, "muted"));
    if (!row.present_in_last_export) details.append(element("p", "Nur im HA-Archiv — nicht im letzten Geräteexport enthalten.", "muted"));
    if (row.changed_seen) details.append(element("p", `Änderung erkannt am ${timestamp(row.changed_seen, timeZone)} · ${row.history_count} frühere Fassungen`, "muted"));
    if (row.conflict_count) details.append(element("p", `${row.conflict_count} Konflikte — aktuelle Archivfassung wurde geschützt. Details im Archivdownload.`, "error"));
    const table = element("table", undefined, "rating-table");
    const head = element("tr");
    head.append(element("th", "Kategorie"), element("th", "Pur"));
    if (s.water) head.append(element("th", "Mit Wasser"));
    table.append(head);
    const keys = new Set([...Object.keys(CATEGORIES), ...Object.keys(s.ratings || {}), ...Object.keys(s.water?.ratings || {})]);
    for (const key of keys) {
      const tr = element("tr");
      tr.append(element("td", CATEGORIES[key] || key), this._ratingCell(s.ratings?.[key]));
      if (s.water) tr.append(this._ratingCell(s.water.ratings?.[key], true));
      table.append(tr);
    }
    details.append(table);
    if (s.notes) details.append(element("p", s.notes));
    if (s.water) {
      details.append(element("p", `Wasser: ${s.water.drops == null ? "Tropfen nicht angegeben" : `${s.water.drops} Tropfen`}`));
      if (s.water.notes) details.append(element("p", s.water.notes));
    }
    details.append(element("p", `UUID: ${s.id}`, "muted"));
    const raw = element("details", undefined, "raw");
    raw.append(element("summary", "Alle gespeicherten Felder"), element("p", JSON.stringify(s, null, 2), "muted"));
    details.append(raw);
    return details;
  }

  _ratingCell(value, water = false) {
    const cell = element("td", undefined, water ? "water" : "pure");
    cell.append(element("span", rating(value), "rating-value"));
    if (Number.isInteger(value) && value >= 0 && value <= 5) {
      const track = element("div", undefined, "rating-track");
      track.setAttribute("aria-hidden", "true");
      const fill = element("div", undefined, "rating-fill");
      fill.setAttribute("style", `width:${value * 20}%`);
      track.append(fill);
      cell.append(track);
    }
    return cell;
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

export class WhiskyOverviewCard extends WhiskyBuddyCard {
  get mode() { return "overview"; }
  static getStubConfig() { return { type: "custom:whisky-buddy-overview-card" }; }
}

export class WhiskyTastingCard extends WhiskyBuddyCard {
  get mode() { return "tasting"; }
  static getStubConfig() { return { type: "custom:whisky-buddy-tasting-card" }; }
}

export class WhiskyWaterCard extends WhiskyBuddyCard {
  get mode() { return "water"; }
  static getStubConfig() { return { type: "custom:whisky-buddy-water-card" }; }
}

export class WhiskyFaceCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._websiteRequest = 0;
    this._websiteTimer = null;
    this._decoration = new DecorationController(this, config => {
      const container = hero(config, this._decoration.seed, this._decoration.day);
      this._hero.replaceChildren(container);
      return container;
    });
  }
  setConfig(config) {
    validateFaceConfig(config);
    if (config.entry_id !== undefined && typeof config.entry_id !== "string") throw new Error("entry_id muss eine Zeichenkette sein.");
    if (config.website_url !== undefined && !websiteUrl(config.website_url)) throw new Error("website_url muss eine vollständige HTTP- oder HTTPS-Adresse ohne Zugangsdaten sein.");
    this.setAttribute("data-theme", cardTheme(config.theme));
    this._stopWebsiteLookup();
    this._resolvedWebsite = null;
    this._websiteDenied = false;
    this._config = config;
    this._signature = null;
    this._paint();
    this._startWebsiteLookup();
  }
  set hass(hass) { this._hass = hass; this._paint(); this._startWebsiteLookup(); }
  connectedCallback() { this._connected = true; this._decoration.connect(); this._startWebsiteLookup(); }
  disconnectedCallback() { this._connected = false; this._decoration.disconnect(); this._stopWebsiteLookup(); }
  getCardSize() { return 4; }
  static getStubConfig() { return { type: "custom:whisky-buddy-face-card" }; }
  _paint() {
    if (!this._config) return;
    const day = dailyKey(this._hass?.config?.time_zone);
    if (day === this._signature) return;
    this._signature = day;
    this._decoration.invalidate();
    const card = element("ha-card", undefined, "face-only");
    card.append(element("p", "WHISKY-BUDDY · EIN GUTER TROPFEN HUMOR", "eyebrow"));
    if (this._config.title !== false) card.append(element("h2", this._config.title || "Dein Whisky-Buddy"));
    this._hero = element("div");
    card.append(this._hero);
    const actions = element("div", undefined, "toolbar");
    this._website = websiteLink(this._config.website_url || this._resolvedWebsite);
    actions.append(this._website);
    card.append(actions);
    this.shadowRoot.replaceChildren(element("style", CARD_STYLES), card);
    this._decoration.update(this._config, this._config.joke_seed || "whisky-buddy", day);
  }

  _startWebsiteLookup() {
    if (!this._config || !this._hass || this._config.website_url) return;
    if (!this._websiteLookupStarted) {
      this._websiteLookupStarted = true;
      void this._resolveWebsite();
    }
    if (this._connected && this._websiteTimer === null) {
      this._websiteTimer = setInterval(() => {
        if (!document.hidden && this._decoration.visible !== false && !this._websiteDenied) void this._resolveWebsite();
      }, 30000);
    }
  }

  _stopWebsiteLookup() {
    clearInterval(this._websiteTimer);
    this._websiteTimer = null;
    this._websiteRequest++;
    this._websitePending = false;
    this._websiteLookupStarted = false;
  }

  async _resolveWebsite() {
    if (!this._hass || this._config.website_url || this._websitePending) return;
    const request = ++this._websiteRequest;
    this._websitePending = true;
    try {
      const entries = await this._hass.callWS({ type: "whisky_buddy/entries" });
      if (request !== this._websiteRequest) return;
      if (!Array.isArray(entries)) return;
      this._websiteDenied = false;
      const entry = this._config.entry_id ? entries.find(item => item.entry_id === this._config.entry_id) : entries[0];
      this._resolvedWebsite = websiteUrl(entry?.website_url);
      updateWebsiteLink(this._website, this._resolvedWebsite);
    } catch (error) {
      if (request !== this._websiteRequest) return;
      this._websiteDenied = error?.code === "unauthorized";
      if (!this._resolvedWebsite) this._website.setAttribute("title", "Automatische Website-Adresse nicht verfügbar. Als HA-Administrator öffnen oder website_url konfigurieren.");
    } finally {
      if (request === this._websiteRequest) this._websitePending = false;
    }
  }
}

const CARDS = [
  ["whisky-buddy-card", WhiskyBuddyCard, "Whisky-Buddy · Archiv", "Alle gesicherten Proben mit Suche und Datumsgruppen"],
  ["whisky-buddy-overview-card", WhiskyOverviewCard, "Whisky-Buddy · Übersicht", "Verkostungen, Proben und Sicherungsstatus"],
  ["whisky-buddy-tasting-card", WhiskyTastingCard, "Whisky-Buddy · Letzte Verkostung", "Alle Proben des neuesten datierten Verkostungstags"],
  ["whisky-buddy-water-card", WhiskyWaterCard, "Whisky-Buddy · Wasser", "Pur und mit Wasser im direkten Vergleich"],
  ["whisky-buddy-face-card", WhiskyFaceCard, "Whisky-Buddy · Gesicht & Witz", "Passives Gesicht mit einem Whisky-Witz — ohne Gerätezugriff"],
];
window.customCards = window.customCards || [];
for (const [type, component, name, description] of CARDS) {
  if (!customElements.get(type)) customElements.define(type, component);
  if (!window.customCards.some(card => card.type === type)) window.customCards.push({ type, name, description, preview: false });
}
