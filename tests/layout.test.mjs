/**
 * Regression: since v13 the core scene navigation is a tall vertical list on the left. The strip must
 * not follow it down the screen. jsdom has no layout, so element rects are stubbed per scenario.
 */
import "./setup.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createServer, createCalendar, createGame, DAY } from "./fakes.mjs";
import { TimeAdapter } from "../scripts/foundry/time.mjs";

function rect(el, r) {
  el.getBoundingClientRect = () => ({ ...r, right: r.left + r.width, bottom: r.top + r.height, x: r.left, y: r.top });
}

async function place({ nav, viewport = { width: 1600, height: 900 } }) {
  const dom = new JSDOM(`<!doctype html><body><div id="ui-middle"></div><nav id="scene-navigation"></nav></body>`, { pretendToBeVisual: true });
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  Object.defineProperty(dom.window, "innerWidth", { value: viewport.width });
  Object.defineProperty(dom.window, "innerHeight", { value: viewport.height });
  globalThis.requestAnimationFrame = (fn) => (fn(), 1);
  const values = new Map([["darkstar-solar-line.offset", 8], ["darkstar-solar-line.collapsed", false], ["darkstar-solar-line.hudVisible", true], ["darkstar-solar-line.animations", true]]);
  const g = createGame({ cal: createCalendar(), worldTime: 108 * DAY });
  globalThis.canvas = { scene: null };
  globalThis.game = { user: { isGM: true }, scenes: {}, time: g.time, modules: g.modules, settings: { get: (m, k) => values.get(`${m}.${k}`), set: async () => {} } };
  rect(document.getElementById("ui-middle"), { left: 60, top: 0, width: 1240, height: 900 });
  rect(document.getElementById("scene-navigation"), nav);
  const { SolarLineHud } = await import("../scripts/foundry/hud.mjs");
  const gm = createServer().session("gm", { gm: true });
  const hud = new SolarLineHud({ ctrl: gm.ctrl, time: new TimeAdapter({ game: g }) });
  hud.mount();
  const root = document.getElementById("darkstar-solar-line-hud");
  return { top: parseInt(root.style.top, 10), left: parseInt(root.style.left, 10), hidden: root.hidden };
}

test("v13/v14 vertical scene list on the left (taller than the screen) does not push the strip down", async () => {
  const p = await place({ nav: { left: 68, top: 8, width: 220, height: 1400 } });
  assert.equal(p.hidden, false);
  assert.equal(p.top, 8, "strip sits at the top of the map area plus the offset");
  assert.equal(p.left, 60 + 1240 / 2, "centred on the usable map area");
});

test("a short horizontal bar crossing the strip (older layout / nav modules) is still avoided", async () => {
  const p = await place({ nav: { left: 60, top: 0, width: 1240, height: 40 } });
  assert.equal(p.top, 48);
});

test("the strip is always clamped on screen", async () => {
  const p = await place({ nav: { left: 300, top: 0, width: 900, height: 60 }, viewport: { width: 1600, height: 150 } });
  assert.ok(p.top <= 150 - 140 + 1);
});
