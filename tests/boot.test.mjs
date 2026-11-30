/**
 * Boots scripts/main.mjs against a minimal double of the Foundry v14 global API, once per build
 * number, to show nothing depends on the build: 14.370 (current) and 14.371 (announced next).
 * It cannot prove behaviour of a build that does not exist yet; it proves no build is checked and
 * that only public, feature-detected entry points are used.
 */
import "./setup.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createCalendar, createGame, DAY } from "./fakes.mjs";

async function boot(build, { gm = true } = {}) {
  const dom = new JSDOM(`<!doctype html><body><div id="ui-middle"></div></body>`, { pretendToBeVisual: true });
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.requestAnimationFrame = (fn) => (fn(), 1);
  const hooks = new Map();
  const errors = [];
  const origError = console.error;
  console.error = (...a) => errors.push(a);
  globalThis.Hooks = {
    on: (n, f) => hooks.set(n, [...(hooks.get(n) ?? []), f]),
    once: (n, f) => hooks.set(n, [...(hooks.get(n) ?? []), f]),
    fire: (n, ...a) => (hooks.get(n) ?? []).forEach((f) => f(...a))
  };
  const registered = new Map();
  const values = new Map();
  const mod = { active: true };
  const g = createGame({ cal: createCalendar(), worldTime: 108 * DAY });
  globalThis.game = {
    version: build,
    release: { build: Number(build.split(".")[1]), generation: 14 },
    user: { isGM: gm },
    data: {},
    i18n: { localize: (k) => k, format: (k) => k },
    time: g.time,
    modules: { get: (id) => (id === "darkstar-solar-line" ? mod : undefined) },
    scenes: { viewed: null },
    keybindings: { register: () => {} },
    settings: {
      register: (ns, k, cfg) => {
        registered.set(k, cfg);
        values.set(k, cfg.default);
      },
      registerMenu: (ns, k, cfg) => registered.set(`menu.${k}`, cfg),
      get: (ns, k) => values.get(k),
      set: async (ns, k, v) => (values.set(k, v), registered.get(k)?.onChange?.(v), v)
    }
  };
  globalThis.foundry = { utils: { randomID: () => "abcdefabcdef" }, applications: { api: { ApplicationV2: class {} } } };
  await import(`../scripts/main.mjs?build=${build}`);
  Hooks.fire("init");
  Hooks.fire("ready");
  Hooks.fire("updateWorldTime", 109 * DAY, DAY, {}, "u");
  Hooks.fire("simple-calendar-date-time-change");
  Hooks.fire("canvasReady");
  console.error = origError;
  return { errors, registered, mod };
}

for (const build of ["14.370", "14.371"]) {
  test(`boots cleanly on Foundry ${build}`, async () => {
    const { errors, registered, mod } = await boot(build);
    assert.deepEqual(errors, []);
    for (const k of ["public", "dscPublic", "privateUser", "privateBrowser", "gmMode", "calendarProvider", "animations"]) assert.ok(registered.has(k), k);
    assert.equal(registered.get("public").scope, "world");
    assert.equal(registered.get("privateUser").scope, "user");
    assert.equal(registered.get("privateBrowser").scope, "client");
    assert.equal(typeof mod.api.audit, "function");
    assert.equal(document.querySelectorAll("#darkstar-solar-line-hud").length, 1);
  });
}
