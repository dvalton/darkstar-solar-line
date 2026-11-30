/**
 * Smoke tests of the HUD and the console in a simulated DOM (jsdom) with minimal game/canvas/
 * ApplicationV2 doubles. They catch runtime and flow errors; they do NOT replace a real Foundry run.
 */
import "./setup.mjs";
import { test, describe, before } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createServer, createCalendar, createGregorianCalendar, createGame, DAY } from "./fakes.mjs";
import { TimeAdapter } from "../scripts/foundry/time.mjs";

let SolarLineHud;
let createConsoleClass;
const tick = () => new Promise((r) => setTimeout(r, 0));

function installGlobals({ gm }) {
  const dom = new JSDOM(
    `<!doctype html><body><div id="interface"><div id="ui-left"></div><div id="ui-middle"><div id="ui-top"><nav id="scene-navigation"></nav></div></div><div id="ui-right"><aside id="sidebar"></aside></div></div></body>`,
    { pretendToBeVisual: true }
  );
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.requestAnimationFrame = (fn) => (fn(), 1);
  const values = new Map([
    ["darkstar-solar-line.collapsed", false],
    ["darkstar-solar-line.offset", 8],
    ["darkstar-solar-line.hudVisible", true],
    ["darkstar-solar-line.animations", true]
  ]);
  const scene = { name: "Bridge", flags: {}, getFlag: (m, k) => scene.flags[k], setFlag: async (m, k, v) => void (scene.flags[k] = v) };
  globalThis.canvas = { scene };
  globalThis.game = {
    user: { isGM: gm },
    scenes: { viewed: scene },
    settings: {
      get: (m, k) => values.get(`${m}.${k}`),
      set: async (m, k, v) => {
        values.set(`${m}.${k}`, v);
        globalThis.__onChange?.();
        return v;
      }
    }
  };
  globalThis.foundry = {
    applications: {
      api: {
        ApplicationV2: class {
          constructor() {
            this.element = document.createElement("div");
            this.rendered = false;
          }
          async render() {
            this._replaceHTML(await this._renderHTML({}, {}), this.element, {});
            this._onRender?.({}, {});
            this.rendered = true;
            return this;
          }
        }
      }
    }
  };
  return { scene };
}

before(async () => {
  installGlobals({ gm: true });
  ({ SolarLineHud } = await import("../scripts/foundry/hud.mjs"));
  ({ createConsoleClass } = await import("../scripts/foundry/console.mjs"));
});

function prepare({ gm, cal = createCalendar(), worldTime = 108 * DAY }) {
  const { scene } = installGlobals({ gm });
  const g = createGame({ cal, worldTime });
  globalThis.game.time = g.time;
  globalThis.game.modules = g.modules;
  return { srv: createServer(), time: new TimeAdapter({ game: g }), scene, g };
}

describe("HUD in a simulated DOM", () => {
  test("GM: single root, detail by click, Esc closes, no duplicate on scene change", async () => {
    const { srv, time } = prepare({ gm: true });
    const gm = srv.session("gm", { gm: true });
    await gm.ctrl.savePrivate({ windowStart: 126 * DAY, windowEnd: 132 * DAY, origin: 90 * DAY });
    await gm.ctrl.setGmMode("forecast");
    const hud = new SolarLineHud({ ctrl: gm.ctrl, time });
    hud.mount();
    hud.mount();
    assert.equal(document.querySelectorAll("#darkstar-solar-line-hud").length, 1);
    const root = document.getElementById("darkstar-solar-line-hud");
    assert.match(root.textContent, /between 18 and 24 days/);
    assert.match(root.textContent, /GM view · nothing published/);
    assert.ok(root.querySelector(".dsl-sun .dsl-surface"), "animated sun present");
    assert.ok(root.querySelector(".dsl-stranglet .dsl-core"), "stranglet present (GM sees the private reference)");
    root.querySelector(".dsl-read").click();
    assert.equal(root.querySelector(".dsl-detail").hidden, false);
    root.querySelector(".dsl-strip").dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    assert.equal(root.querySelector(".dsl-detail").hidden, true);
    for (let i = 0; i < 5; i++) hud.render();
    assert.equal(document.querySelectorAll(".dsl-strip").length, 1);
  });

  test("player before the first publication: nothing is revealed", () => {
    const { srv, time } = prepare({ gm: false });
    const hud = new SolarLineHud({ ctrl: srv.session("p", { gm: false }).ctrl, time });
    hud.mount();
    const root = document.getElementById("darkstar-solar-line-hud");
    assert.equal(root.hidden, true);
    assert.equal(root.innerHTML, "");
  });

  test("player: hidden scene hides the strip; collapse/expand; animations setting adds dsl-still", async () => {
    const { srv, time, scene } = prepare({ gm: false });
    const gm = srv.session("gm", { gm: true });
    gm.ctrl.setDraft("none");
    await gm.ctrl.applyToParty(time.now());
    const pl = srv.session("p", { gm: false });
    const hud = new SolarLineHud({ ctrl: pl.ctrl, time });
    globalThis.__onChange = () => hud.render();
    hud.mount();
    const root = document.getElementById("darkstar-solar-line-hud");
    assert.match(root.textContent, /no arrival forecast/);
    root.querySelector(".dsl-collapse").click();
    await tick();
    assert.ok(root.querySelector(".dsl-collapsed"));
    root.querySelector(".dsl-expand").click();
    await tick();
    assert.ok(!root.querySelector(".dsl-collapsed"));
    await game.settings.set("darkstar-solar-line", "animations", false);
    assert.ok(root.querySelector(".dsl-strip.dsl-still"));
    scene.flags.hidden = true;
    hud.render();
    assert.equal(root.hidden, true);
    assert.equal(pl.ctrl.published().state, "none", "hiding is not a knowledge state");
    globalThis.__onChange = null;
  });
});

describe("GM console in a simulated DOM", () => {
  test("full flow: save schedule, private mode, draft, preview, cancel, blocked apply, apply", async () => {
    const { srv, time } = prepare({ gm: true });
    const gm = srv.session("gm", { gm: true });
    const pl = srv.session("p", { gm: false });
    let changes = 0;
    const Console = createConsoleClass({ ctrl: gm.ctrl, time, onChange: () => changes++ });
    const app = new Console();
    await app.render();
    const el = () => app.element;
    assert.ok(el().querySelector(".dsl-panel-private .dsl-gm-mode"));
    assert.ok(el().querySelector(".dsl-panel-public .dsl-party-mode"));
    assert.ok(el().querySelector(".dsl-panel-public .dsl-apply"));
    assert.ok(!el().querySelector(".dsl-panel-private .dsl-apply"), "publishing command is separate from the private selector");
    assert.equal(el().querySelectorAll(".dsl-gm-mode input[type=radio]").length, 4);
    assert.equal(el().querySelectorAll(".dsl-party-mode input[type=radio]").length, 4);

    const f = el().querySelector(".dsl-form");
    const set = (n, v) => (f.querySelector(`[name="${n}"]`).value = String(v));
    set("windowStart-day", 7); set("windowStart-month", 5); set("windowStart-year", 0);
    set("windowEnd-day", 13); set("windowEnd-month", 5); set("windowEnd-year", 0);
    el().querySelector(".dsl-save").click();
    await tick();
    assert.equal(gm.ctrl.privateSchedule().windowStart, 126 * DAY);
    assert.equal(gm.ctrl.privateSchedule().windowEnd, 132 * DAY);
    assert.equal(srv.world.public, null, "saving does not publish");

    const pick = (sel) => {
      const r = el().querySelector(sel);
      r.checked = true;
      r.dispatchEvent(new window.Event("change", { bubbles: true }));
    };
    pick('.dsl-gm-mode input[value="impact"]');
    await tick();
    assert.equal(gm.ctrl.gmMode(), "impact");
    assert.equal(srv.worldWrites.length, 0);

    pick('.dsl-party-mode input[value="forecast"]');
    assert.match(el().querySelector(".dsl-preview").textContent, /Draft preview[\s\S]*between 18 and 24 days/);
    assert.equal(srv.world.public, null);
    el().querySelector(".dsl-cancel").click();
    await tick();
    assert.equal(gm.ctrl.draft(), null);

    pick('.dsl-party-mode input[value="exact"]');
    assert.match(el().querySelector(".dsl-preview").textContent, /Impact instant/);
    el().querySelector(".dsl-apply").click();
    await tick();
    assert.match(el().querySelector(".dsl-msg").textContent, /Publication blocked/);
    assert.equal(srv.world.public, null);

    pick('.dsl-party-mode input[value="forecast"]');
    el().querySelector(".dsl-apply").click();
    await tick();
    assert.equal(pl.ctrl.published().state, "forecast");
    assert.match(el().querySelector(".dsl-published").textContent, /Forecast · revision 1/);
    assert.equal(gm.ctrl.gmMode(), "impact", "publishing does not change the GM mode");

    const f2 = el().querySelector(".dsl-form");
    f2.querySelector('[name="impact-day"]').value = "31";
    f2.querySelector('[name="impact-month"]').value = "5";
    f2.querySelector('[name="impact-year"]').value = "0";
    el().querySelector(".dsl-save").click();
    await tick();
    assert.match(el().querySelector(".dsl-form-errors").textContent, /Impact instant: That day does not exist/);
    assert.equal(gm.ctrl.privateSchedule().impact, null);
    assert.ok(changes >= 1);
  });

  test("canon: on a Gregorian calendar the button loads launch and impact; nothing is published", async () => {
    const { srv, time } = prepare({ gm: true, cal: createGregorianCalendar(), worldTime: 0 });
    const gm = srv.session("gm", { gm: true });
    const app = new (createConsoleClass({ ctrl: gm.ctrl, time, onChange: () => {} }))();
    await app.render();
    assert.match(app.element.querySelector(".dsl-canon").textContent, /verified as Gregorian/);
    app.element.querySelector(".dsl-canon-load").click();
    await tick();
    const p = gm.ctrl.privateSchedule();
    assert.deepEqual(time.provider.components(p.origin), { year: 2505, month: 12, day: 25, hour: 0, minute: 0, second: 0 });
    assert.deepEqual(time.provider.components(p.impact), { year: 2529, month: 11, day: 24, hour: 23, minute: 44, second: 49 });
    assert.equal(srv.world.public, null);
    assert.match(app.element.querySelector(".dsl-canon").textContent, /Heliopause · enters the Solar System/);
  });

  test("canon: non-Gregorian calendar needs the reference first", async () => {
    const { srv, time } = prepare({ gm: true });
    const gm = srv.session("gm", { gm: true });
    const app = new (createConsoleClass({ ctrl: gm.ctrl, time, onChange: () => {} }))();
    await app.render();
    assert.match(app.element.querySelector(".dsl-canon").textContent, /not a verified Gregorian calendar/);
    app.element.querySelector(".dsl-canon-load").click();
    await tick();
    assert.match(app.element.querySelector(".dsl-msg").textContent, /Set the approach reference/);
    await gm.ctrl.savePrivate({ origin: 10 * DAY });
    app.element.querySelector(".dsl-canon-load").click();
    await tick();
    assert.ok(gm.ctrl.privateSchedule().impact > 10 * DAY);
  });

  test("DSC in the console: enable, save private note, publish signal", async () => {
    const { srv, time } = prepare({ gm: true });
    const gm = srv.session("gm", { gm: true });
    const app = new (createConsoleClass({ ctrl: gm.ctrl, time, onChange: () => {} }))();
    await app.render();
    const el = app.element;
    const chk = el.querySelector("[name=dscEnabled]");
    chk.checked = true;
    chk.dispatchEvent(new window.Event("change", { bubbles: true }));
    await tick();
    assert.equal(srv.world.dscPublic.enabled, true);
    el.querySelector("[name=dsc-legitimacy-note]").value = "Council divided";
    el.querySelector(".dsl-dsc-save").click();
    await tick();
    assert.equal(gm.ctrl.privateSchedule().dsc.legitimacy.note, "Council divided");
    assert.ok(!JSON.stringify(srv.world).includes("Council divided"));
    el.querySelector("[name=newSignal]").value = "The dock crew awaits second authorisation";
    el.querySelector(".dsl-dsc-publish").click();
    await tick();
    assert.equal(srv.world.dscPublic.signals.length, 1);
  });
});
