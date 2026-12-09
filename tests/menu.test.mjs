import "./setup.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildModel } from "../scripts/core/model.mjs";
import { renderStrip, renderMenu } from "../scripts/core/render.mjs";

const model = buildModel({ state: "none", data: {} }, 0, null);
const kit = [
  { id: "contacts", name: "Cutout Ledger", sub: "Contact Index" }, { id: "crisis", name: "Red Horizon", sub: "Crisis dashboard" },
  { id: "lightlag", name: "Photon Clock", sub: "Light-delay calculator" }, { id: "retrieval", name: "Quartermaster Drop", sub: "Equipment retrieval" },
  { id: "freeman", name: "Free the Freeman", sub: "" }, { id: "net", name: "Overwatch Link", sub: "Tactical net" }
];

test("the HUD shows one field-kit button instead of separate Crisis and Freeman buttons", () => {
  const html = renderStrip(model, { id: "hud", tools: kit, crisis: true, freeman: true });
  assert.match(html, /dsl-menu-btn/);
  assert.doesNotMatch(html, /dsl-crisis-btn|dsl-freeman-btn/);
  assert.match(html, /<nav class="dsl-menu"[^>]* hidden>/, "closed by default");
  for (const k of kit) assert.match(html, new RegExp(`data-tool="${k.id}"`));
  assert.match(html, />Free the Freeman</);
});

test("the menu opens, and disappears when there is nothing to open", () => {
  assert.doesNotMatch(renderStrip(model, { id: "hud", tools: kit, menuOpen: true }), /class="dsl-menu"[^>]* hidden/);
  const none = renderStrip(model, { id: "hud", tools: [] });
  assert.doesNotMatch(none, /dsl-menu/);
  assert.match(renderMenu(kit.slice(0, 1)), /role="menuitem"/);
});

test("the approach label no longer repeats the reading", () => {
  assert.notEqual(model.label.toLowerCase(), "solar approach");
  assert.ok(!model.main.toLowerCase().startsWith(model.label.toLowerCase()));
});
