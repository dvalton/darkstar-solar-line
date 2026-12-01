import "./setup.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { buildModel } from "../scripts/core/model.mjs";
import { renderStrip } from "../scripts/core/render.mjs";

test("clock ticks patch the strip in place: Sun nodes survive, so animations are not restarted", async () => {
  const dom = new JSDOM("<!doctype html><body><div id=r></div></body>");
  globalThis.document = dom.window.document;
  const { patchHTML } = await import("../scripts/foundry/patch.mjs");
  const D = 86400;
  const fmt = { scale: { secDay: D, secHour: 3600, secMinute: 60 }, date: (t) => `T${t}` };
  const view = { v: 1, state: "exact", rev: 1, publishedAt: 0, data: { impact: 130 * D }, milestones: true };
  const root = document.getElementById("r");
  patchHTML(root, renderStrip(buildModel(view, 100 * D, fmt), { id: "h" }));
  const sun = root.querySelector(".dsl-surface");
  const corona = root.querySelector(".dsl-corona");
  const core = root.querySelector(".dsl-stranglet .dsl-core");
  for (let s = 1; s <= 30; s++) {
    patchHTML(root, renderStrip(buildModel(view, 100 * D + s * 3600, fmt), { id: "h" }));
  }
  assert.equal(root.querySelector(".dsl-surface"), sun, "same Sun surface node");
  assert.equal(root.querySelector(".dsl-corona"), corona, "same corona node");
  assert.equal(root.querySelector(".dsl-stranglet .dsl-core"), core, "same stranglet node");
  assert.match(root.textContent, /Impact in 28 days 18 h/, "text still updates");
  const expected = document.createElement("div");
  expected.innerHTML = renderStrip(buildModel(view, 100 * D + 30 * 3600, fmt), { id: "h" });
  assert.equal(root.innerHTML, expected.innerHTML, "patched DOM equals a fresh render");
});
