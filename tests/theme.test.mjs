import assert from "node:assert/strict";
import { test } from "node:test";
import { CARD_STYLES, cardTheme } from "../custom_components/whisky_buddy/frontend/presentation.js";

test("Buddy bleibt Standard, default ist ein explizites HA-Farbpreset", () => {
  assert.equal(cardTheme(undefined), "buddy");
  assert.equal(cardTheme("buddy"), "buddy");
  assert.equal(cardTheme("default"), "default");
  for (const value of ["dark", "light", "", null, false, 1, {}]) assert.throws(() => cardTheme(value), /buddy oder default/);
});

test("Default überschreibt nur Farben, nicht Geometrie oder Animation", () => {
  const overrides = [...CARD_STYLES.matchAll(/:host\(\[data-theme="default"\]\)(?: ha-card)?\s*\{([^}]+)\}/g)].map(match => match[1]).join(" ");
  assert.match(overrides, /--buddy-amber:var\(--primary-color\)/);
  assert.match(overrides, /--buddy-water:var\(--accent-color,var\(--primary-color\)\)/);
  assert.match(overrides, /background:var\(--ha-card-background,var\(--card-background-color\)\)/);
  assert.match(overrides, /border-color:var\(--ha-card-border-color,var\(--divider-color\)\)/);
  assert.doesNotMatch(overrides, /padding|radius|width|height|display|animation|grid|gap/);
  assert.match(CARD_STYLES, /--buddy-amber: #c48735/);
});
