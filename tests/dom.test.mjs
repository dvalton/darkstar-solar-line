/**
 * Smoke tests of the HUD and the console in a simulated DOM (jsdom) with minimal game/canvas/
 * ApplicationV2 doubles. They catch runtime and flow errors; they do NOT replace a real Foundry run.
 */
import { samplePack } from "./sample-pack.mjs";
import "./setup.mjs";
import { test, describe, before } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createServer, createCalendar, createGregorianCalendar, createGame, DAY } from "./fakes.mjs";
import { TimeAdapter } from "../scripts/foundry/time.mjs";
import { canonInstants } from "../scripts/core/canon.mjs";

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
    ["darkstar-solar-line.motion", "auto"]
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

  test("player: hidden scene hides the strip; collapse/expand; motion off adds dsl-still", async () => {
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
    await game.settings.set("darkstar-solar-line", "motion", "off");
    assert.ok(root.querySelector(".dsl-strip.dsl-still"));
    scene.flags.hidden = true;
    hud.render();
    assert.equal(root.hidden, true);
    assert.equal(pl.ctrl.published().state, "none", "hiding is not a knowledge state");
    globalThis.__onChange = null;
  });
});

describe("GM console in a simulated DOM", () => {
  test("full flow: private mode, draft, preview, cancel, blocked apply, apply (canon schedule)", async () => {
    const { srv, time } = prepare({ gm: true, cal: createGregorianCalendar(), worldTime: 0 });
    const canon = (stored) => canonInstants({ provider: time.provider, launchAnchor: stored?.canonAnchor ?? null });
    const gm = srv.session("gm", { gm: true, canon });
    const pl = srv.session("p", { gm: false });
    globalThis.game.time.worldTime = canon(null).windowStart - 30 * DAY; // late 2528
    let changes = 0;
    const app = new (createConsoleClass({ ctrl: gm.ctrl, time, onChange: () => changes++ }))();
    await app.render();
    const el = () => app.element;
    assert.ok(el().querySelector(".dsl-panel-private .dsl-gm-mode"));
    assert.ok(el().querySelector(".dsl-panel-public .dsl-party-mode"));
    assert.ok(!el().querySelector(".dsl-panel-private .dsl-apply"), "publishing command is separate from the private selector");
    assert.equal(el().querySelectorAll('.dsl-form input[type="number"]').length, 0, "no date fields on a Gregorian calendar");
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
    assert.match(el().querySelector(".dsl-preview").textContent, /Draft preview[\s\S]*between 30 and 760 days/);
    assert.equal(srv.world.public, null);
    el().querySelector(".dsl-cancel").click();
    await tick();
    assert.equal(gm.ctrl.draft(), null);
    pick('.dsl-party-mode input[value="impact"]');
    el().querySelector(".dsl-apply").click();
    await tick();
    assert.match(el().querySelector(".dsl-msg").textContent, /Publication blocked/, "impact not reached yet");
    assert.equal(srv.world.public, null);
    pick('.dsl-party-mode input[value="forecast"]');
    el().querySelector(".dsl-apply").click();
    await tick();
    assert.equal(pl.ctrl.published().state, "forecast");
    assert.match(el().querySelector(".dsl-published").textContent, /Forecast · revision 1/);
    // disclosure checkboxes save immediately
    const chk = el().querySelector("[name=originDisclosable]");
    chk.checked = true;
    chk.dispatchEvent(new window.Event("change", { bubbles: true }));
    await tick();
    assert.equal(gm.ctrl.storedSchedule().originDisclosable, true);
    assert.ok(changes >= 1);
  });

  test("canon on a Gregorian calendar: fixed dates listed, milestone table includes the ejection", async () => {
    const { srv, time } = prepare({ gm: true, cal: createGregorianCalendar(), worldTime: 0 });
    const canon = (stored) => canonInstants({ provider: time.provider, launchAnchor: stored?.canonAnchor ?? null });
    const gm = srv.session("gm", { gm: true, canon });
    const app = new (createConsoleClass({ ctrl: gm.ctrl, time, onChange: () => {} }))();
    await app.render();
    const form = app.element.querySelector(".dsl-form").textContent;
    assert.match(form, /verified as Gregorian/);
    for (const s of ["25 December 2505, 04:12", "1 January 2529, 00:00", "31 December 2530, 23:59", "25 December 2529, 19:33", "11 January 2530, 18:00"]) assert.ok(form.includes(s), s);
    assert.ok(!app.element.querySelector("[name=useCanon]"), "no manual/canon switch any more");
    const table = app.element.querySelector(".dsl-canon").textContent;
    for (const s of ["Heliopause · enters the Solar System", "Launch light reaches the Sun", "Ejection threshold"]) assert.ok(table.includes(s), s);
    assert.equal(app.element.querySelector(".dsl-canon").open, false, "canon details start collapsed (shorter window)");
    assert.equal(srv.world.public, null);
  });

  test("canon on a non-Gregorian calendar asks for the launch anchor, then places every event from it", async () => {
    const { srv, time } = prepare({ gm: true });
    const canon = (stored) => canonInstants({ provider: time.provider, launchAnchor: stored?.canonAnchor ?? null });
    const gm = srv.session("gm", { gm: true, canon });
    const app = new (createConsoleClass({ ctrl: gm.ctrl, time, onChange: () => {} }))();
    await app.render();
    assert.match(app.element.querySelector(".dsl-form").textContent, /Set the world date that stands for the launch/);
    const f = app.element.querySelector(".dsl-form");
    f.querySelector('[name="canonAnchor-day"]').value = "1";
    f.querySelector('[name="canonAnchor-month"]').value = "1";
    f.querySelector('[name="canonAnchor-year"]').value = "3";
    app.element.querySelector(".dsl-save").click();
    await tick();
    const p = gm.ctrl.privateSchedule();
    assert.equal(p.origin, 3 * 360 * DAY);
    assert.ok(p.impact > p.origin && p.ejection > p.impact);
  });

  test("Crisis and Freeman tabs: import pack, set metric, reveal, publish", async () => {
    const { srv, time } = prepare({ gm: true });
    const gm = srv.session("gm", { gm: true });
    const pl = srv.session("p", { gm: false });
    const app = new (createConsoleClass({ ctrl: gm.ctrl, time, onChange: () => {} }))();
    await app.render();
    const el = app.element;
    el.querySelector('.dsl-c-tabbtn[data-pane="crisis"]').click();
    await tick();
    assert.equal(el.querySelector('.dsl-c-pane[data-pane="crisis"]').hidden, false);
    assert.equal(el.querySelector('.dsl-c-pane[data-pane="solar"]').hidden, true);
    assert.match(el.querySelector(".dsl-crisis-body").textContent, /No content pack loaded/);
    await gm.ctrl.importPack(samplePack());
    app.refreshLive();
    const input = el.querySelector('[name="metric:morale"]');
    input.value = "30";
    input.dispatchEvent(new window.Event("change", { bubbles: true }));
    await tick();
    assert.equal(gm.ctrl.crisisState().values.morale, 30);
    assert.match(el.querySelector(".dsl-crisis-body").textContent, /Unpublished changes/);
    assert.equal(srv.world.crisisPublic, null, "nothing leaves before Publish");
    el.querySelector(".dsl-publish-crisis").click();
    await tick();
    assert.equal(pl.ctrl.crisisPublished().metrics.find((m) => m.id === "morale").value, 30);
    assert.ok(!JSON.stringify(srv.world).includes("SAMPLE-GM-NOTE"));
    assert.ok(!JSON.stringify(srv.world).includes("SAMPLE-HIDDEN-TEXT"), "unrevealed consequence text stays private");
    const rv = el.querySelector('[name="creveal:low-morale"]');
    rv.checked = true;
    rv.dispatchEvent(new window.Event("change", { bubbles: true }));
    await tick();
    el.querySelector(".dsl-publish-crisis").click();
    await tick();
    assert.ok(JSON.stringify(srv.world.crisisPublic).includes("SAMPLE-HIDDEN-TEXT"));
    el.querySelector("[name=newSignal]").value = "The dock crew awaits second authorisation";
    el.querySelector(".dsl-dsc-publish").click();
    await tick();
    assert.equal(srv.world.dscPublic.signals.length, 1);
    // Freeman
    el.querySelector('.dsl-c-tabbtn[data-pane="freeman"]').click();
    await tick();
    el.querySelector(".dsl-publish-freeman").click();
    await tick();
    assert.deepEqual(Object.keys(srv.world.freemanPublic).sort(), ["publishedAt", "rev", "teaser", "unlocked", "v"]);
    const un = el.querySelector("[name=funlock]");
    un.checked = true;
    un.dispatchEvent(new window.Event("change", { bubbles: true }));
    await tick();
    el.querySelector(".dsl-publish-freeman").click();
    await tick();
    const fp = srv.world.freemanPublic;
    assert.equal(fp.unlocked, true);
    assert.ok(fp.keys.every((k) => k.revealed === false && !("name" in k)));
  });

});
