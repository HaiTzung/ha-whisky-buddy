import assert from "node:assert/strict";
import { test } from "node:test";
import { websiteUrl } from "../custom_components/whisky_buddy/frontend/presentation.js";

test("Website-Links erlauben nur absolute HTTP(S)-Adressen ohne Zugangsdaten", () => {
  assert.equal(websiteUrl("http://192.168.178.187"), "http://192.168.178.187/");
  assert.equal(websiteUrl("https://buddy.example.test/"), "https://buddy.example.test/");
  for (const value of [null, undefined, "", "bad", "//example.test", "/local/path", "javascript:alert(1)", "data:text/html,bad", "file:///etc/passwd", "http://user@192.168.1.1/", "https://user:password@example.test/", 123]) {
    assert.equal(websiteUrl(value), null);
  }
});
