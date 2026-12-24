import { createFace, jokeForDay } from "./faces.js";

export function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = String(text);
  if (className) node.className = className;
  return node;
}

export function cardTheme(value) {
  const theme = value === undefined ? "buddy" : value;
  if (theme !== "buddy" && theme !== "default") throw new Error("theme muss buddy oder default sein.");
  return theme;
}

export function websiteUrl(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return null;
    return url.href;
  } catch { return null; }
}

export function updateWebsiteLink(link, value) {
  const url = websiteUrl(value);
  if (url) link.setAttribute("href", url);
  else link.removeAttribute("href");
  link.setAttribute("aria-disabled", String(!url));
  link.setAttribute("tabindex", url ? "0" : "-1");
  link.setAttribute("title", url ? "Whisky-Buddy-Website in einem neuen Tab öffnen" : "Website-Adresse noch nicht verfügbar. Bei der Gesichtskarte website_url konfigurieren.");
}

export function websiteLink(value) {
  const link = element("a", "Website öffnen", "website-link");
  link.setAttribute("target", "_blank");
  link.setAttribute("rel", "noopener noreferrer");
  link.setAttribute("aria-label", "Whisky-Buddy-Website in einem neuen Tab öffnen");
  updateWebsiteLink(link, value);
  return link;
}

export const CARD_STYLES = `
  :host { --buddy-amber: #c48735; --buddy-water:#5f9cad; --buddy-soft: color-mix(in srgb, var(--buddy-amber) 9%, var(--card-background-color)); }
  :host([data-theme="default"]) { --buddy-amber:var(--primary-color); --buddy-soft:var(--card-background-color); --buddy-water:var(--accent-color,var(--primary-color)); }
  ha-card { display:block; padding:22px; border-radius:var(--ha-card-border-radius,18px); overflow:hidden; background:linear-gradient(145deg,var(--buddy-soft),var(--card-background-color) 65%); border:1px solid color-mix(in srgb,var(--buddy-amber) 22%,var(--divider-color)); }
  :host([data-theme="default"]) ha-card { background:var(--ha-card-background,var(--card-background-color)); border-color:var(--ha-card-border-color,var(--divider-color)); }
  .heading { display:flex; justify-content:space-between; align-items:start; gap:12px; margin-bottom:18px; }
  .eyebrow { text-transform:uppercase; letter-spacing:.16em; color:var(--buddy-amber); font-size:10px; font-weight:700; margin:0 0 6px; }
  h2 { font-size:23px; letter-spacing:-.03em; margin:0; font-weight:650; }
  h3 { font-size:14px; margin:24px 0 12px; color:var(--secondary-text-color); }
  .badge { border-radius:24px; padding:6px 10px; background:var(--buddy-soft); color:var(--secondary-text-color); font-size:11px; white-space:nowrap; }
  .badge.online { color:var(--primary-text-color); background:color-mix(in srgb,var(--success-color,#238b62) 12%,var(--card-background-color)); }
  .badge.offline { color:var(--buddy-amber); }
  .toolbar { display:flex; gap:8px; flex-wrap:wrap; align-items:center; margin:14px 0; }
  input,select,button { font:inherit; color:var(--primary-text-color); background:var(--card-background-color); padding:9px 12px; border:1px solid var(--divider-color); border-radius:10px; max-width:100%; box-sizing:border-box; }
  input[type=search] { flex:1; min-width:130px; } select { min-width:0; }
  input[type=checkbox] { accent-color:var(--buddy-amber); }
  button { cursor:pointer; font-size:12px; font-weight:600; } button.primary { border-color:var(--buddy-amber); background:var(--buddy-soft); }
  .website-link { display:inline-flex; align-items:center; font:inherit; font-size:12px; font-weight:600; color:var(--primary-text-color); background:var(--buddy-soft); padding:9px 12px; border:1px solid var(--buddy-amber); border-radius:10px; text-decoration:none; }
  .website-link[aria-disabled="true"] { opacity:.5; cursor:default; }
  button:disabled { opacity:.5; cursor:default; } [hidden] { display:none !important; }
  button:focus-visible,input:focus-visible,select:focus-visible,summary:focus-visible,.website-link:focus-visible { outline:2px solid var(--buddy-amber); outline-offset:3px; }
  label { font-size:12px; } .muted { color:var(--secondary-text-color); font-size:12px; line-height:1.6; }
  .error { color:var(--error-color,#c62828); font-size:12px; } .error:empty { display:none; }
  .metrics { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px; margin:18px 0; }
  .metric { background:var(--card-background-color); border:1px solid var(--divider-color); border-radius:14px; padding:16px; min-width:0; }
  .metric-value { display:block; font-size:30px; font-weight:650; letter-spacing:-.05em; color:var(--buddy-amber); line-height:1.1; }
  .metric-label { display:block; margin-top:7px; font-size:11px; color:var(--secondary-text-color); }
  .hero { display:flex; gap:18px; align-items:center; margin:14px 0 20px; }
  .portrait { width:132px; flex:0 0 132px; } .buddy-face { width:100%; display:block; height:auto; filter:drop-shadow(0 6px 12px #0002); }
  [data-animate="true"] .buddy-features { animation:buddy-breathe 4.8s ease-in-out infinite; animation-play-state:paused; }
  [data-animate="true"] .buddy-eye { transform-box:view-box; animation:buddy-blink 4.2s linear infinite; animation-play-state:paused; }
  [data-motion="running"] [data-animate="true"] .buddy-features,[data-motion="running"] [data-animate="true"] .buddy-eye { animation-play-state:running; }
  @keyframes buddy-breathe { 0%,100% { transform:translateY(0); } 50% { transform:translateY(2px); } }
  @keyframes buddy-blink { 0%,93%,100% { transform:scaleY(1); } 95%,97% { transform:scaleY(.08); } }
  @media(prefers-reduced-motion:reduce) { .buddy-features,.buddy-eye { animation:none !important; } }
  .speech { position:relative; flex:1; margin:0; padding:15px 17px; background:var(--card-background-color); border:1px solid var(--divider-color); border-radius:16px 16px 16px 4px; font-size:13px; line-height:1.65; color:var(--primary-text-color); white-space:pre-wrap; overflow-wrap:anywhere; }
  .face-only .hero { flex-direction:column; } .face-only .portrait { width:240px; max-width:100%; flex-basis:auto; } .face-only .speech { text-align:center; border-radius:18px; }
  .sample { background:var(--card-background-color); border:1px solid var(--divider-color); border-radius:14px; padding:14px; margin:9px 0; }
  summary { cursor:pointer; font-weight:600; font-size:14px; } .sample-title { display:inline; }
  p { white-space:pre-wrap; overflow-wrap:anywhere; } .sample-meta { font-size:12px; color:var(--secondary-text-color); line-height:1.7; }
  .rating-table { width:100%; border-collapse:collapse; margin:14px 0; font-size:12px; table-layout:fixed; }
  th,td { text-align:left; padding:9px 5px; border-bottom:1px solid var(--divider-color); overflow-wrap:anywhere; }
  th { color:var(--secondary-text-color); font-size:11px; font-weight:500; } .rating-value { font-size:11px; }
  .rating-track { height:4px; border-radius:4px; background:var(--divider-color); margin-top:6px; overflow:hidden; }
  .rating-fill { height:100%; background:var(--buddy-amber); border-radius:4px; } .water .rating-fill { background:var(--buddy-water); }
  .pagination { display:flex; justify-content:space-between; align-items:center; gap:8px; margin-top:18px; }
  .raw { border-top:1px solid var(--divider-color); padding-top:12px; margin-top:14px; } .raw summary { font-size:11px; color:var(--secondary-text-color); }
  @media(max-width:380px) { ha-card { padding:16px; } .hero { flex-direction:column; } .portrait { flex-basis:auto; } h2 { font-size:20px; } }
`;

export function hero(config, seed, day) {
  const container = element("div", undefined, "hero");
  container.hidden = config.show_face === false && config.show_joke === false;
  if (config.show_face !== false) {
    const portrait = element("div", undefined, "portrait");
    portrait.append(createFace(config));
    container.append(portrait);
  }
  if (config.show_joke !== false) container.append(element("p", config.joke ?? jokeForDay(seed, day, config.joke_index), "speech"));
  return container;
}

export function metricTile(value, label) {
  const tile = element("div", undefined, "metric");
  tile.append(element("strong", value ?? "—", "metric-value"), element("span", label, "metric-label"));
  return tile;
}
