import "./setup.mjs";
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { createServer, createCalendar, createSimpleCalendar, createGame, DAY } from "./fakes.mjs";
import { TimeAdapter, NativeProvider, ID_SC_REBORN, ID_SC_ORIGINAL } from "../scripts/foundry/time.mjs";
import { buildModel } from "../scripts/core/model.mjs";
import { renderStrip } from "../scripts/core/render.mjs";

function setup({ cal = createCalendar(), sc = null, active = [], pref = "auto", worldTime = 108 * DAY } = {}) {
  const game = createGame({ cal, active, worldTime });
  const env = { game, preference: () => pref };
  if (sc) env.SimpleCalendar = sc(cal, game);
  return { game, time: new TimeAdapter(env), cal };
}
async function publishWindow(srv, time, start, end) {
  const gm = srv.session("gm", { gm: true });
  await gm.ctrl.savePrivate({ windowStart: start, windowEnd: end });
  gm.ctrl.setDraft("forecast");
  assert.equal((await gm.ctrl.applyToParty(time.now())).ok, true);
  return gm;
}
const reading = (pl, time) => buildModel(pl.ctrl.published(), time.now(), time.fmt()).main;
/** What the module does on each event: invalidate, re-read worldTime, recompute. */
const event = (time) => time.reevaluate();

const SCENARIOS = [
  ["native clock", {}],
  ["Simple Calendar Reborn (API double)", { sc: (cal, game) => createSimpleCalendar(cal, game), active: [ID_SC_REBORN] }]
];

describe("window 126–132 read on day 108, advance 5 days, reload and rewind", () => {
  for (const [name, opts] of SCENARIOS) {
    test(name, async () => {
      const { game, time } = setup(opts);
      assert.equal(time.provider.id, opts.active ? "sc-reborn" : "native");
      const srv = createServer();
      await publishWindow(srv, time, 126 * DAY, 132 * DAY);
      let pl = srv.session("p", { gm: false });
      assert.equal(reading(pl, time), "Estimated arrival · between 18 and 24 days");
      game.time.worldTime += 5 * DAY;
      event(time); // updateWorldTime
      event(time); // simple-calendar-date-time-change (duplicate)
      assert.equal(reading(pl, time), "Estimated arrival · between 13 and 19 days", "not 8–14: the advance is never applied twice");
      pl.close();
      pl = srv.session("p", { gm: false });
      game.time.worldTime -= 5 * DAY;
      event(time);
      assert.equal(reading(pl, time), "Estimated arrival · between 18 and 24 days");
      const tab2 = setup({ ...opts, worldTime: game.time.worldTime });
      assert.equal(reading(srv.session("tab2", { gm: false }), tab2.time), "Estimated arrival · between 18 and 24 days");
      game.time.worldTime = 128 * DAY;
      event(time);
      assert.equal(reading(pl, time), "Inside the forecast window");
      game.time.worldTime = 133 * DAY;
      event(time);
      assert.equal(reading(pl, time), "Window closed · unconfirmed");
    });
  }

  test("paused clock: without a worldTime change nothing moves, however many events arrive", async () => {
    const { time } = setup();
    const srv = createServer();
    await publishWindow(srv, time, 126 * DAY, 132 * DAY);
    const pl = srv.session("p", { gm: false });
    const a = reading(pl, time);
    for (let i = 0; i < 50; i++) event(time);
    assert.equal(reading(pl, time), a);
  });
});

describe("calendar adapter", () => {
  test("civil dates map to the same absolute instant (round trip, native)", () => {
    const { time } = setup({ cal: createCalendar({ yearZero: 4300 }) });
    const r = time.provider.toInstant({ year: 4300, month: 5, day: 19, hour: 13, minute: 5 });
    assert.equal(r.ok, true);
    assert.equal(r.t, (4 * 30 + 18) * DAY + 13 * 3600 + 5 * 60);
    assert.deepEqual(time.provider.components(r.t), { year: 4300, month: 5, day: 19, hour: 13, minute: 5, second: 0 });
    assert.equal(time.provider.toInstant({ year: 4300, month: 2, day: 31 }).ok, false);
    assert.equal(time.provider.toInstant({ year: 4300, month: 13, day: 1 }).ok, false);
    assert.equal(time.provider.toInstant({ year: 4300, month: 1, day: 1, hour: 24 }).ok, false);
  });

  test("custom calendar with 30-hour days and irregular months", async () => {
    const cal = createCalendar({ hoursPerDay: 30, months: [{ name: "Primo", days: 40 }, { name: "Secundo", days: 25 }, { name: "Tertio", days: 61 }] });
    const D30 = 30 * 3600;
    const { game, time } = setup({ cal, worldTime: 108 * D30 });
    assert.equal(time.scale.secDay, D30);
    const srv = createServer();
    await publishWindow(srv, time, 126 * D30, 132 * D30);
    const pl = srv.session("p", { gm: false });
    assert.equal(reading(pl, time), "Estimated arrival · between 18 and 24 days");
    game.time.worldTime += 5 * D30;
    event(time);
    assert.equal(reading(pl, time), "Estimated arrival · between 13 and 19 days");
    const r = time.provider.toInstant({ year: 0, month: 3, day: 1, hour: 29 });
    assert.equal(r.t, 65 * D30 + 29 * 3600);
    assert.equal(time.format(r.t), "1 Tertio 0, 29:00");
  });

  test("desynchronised Simple Calendar: GM diagnostic and native fallback, bases never combined", () => {
    const { time } = setup({ sc: (cal, game) => createSimpleCalendar(cal, game, { offset: 3600 }), active: [ID_SC_REBORN] });
    assert.equal(time.provider.id, "native");
    assert.equal(time.diagnostic.sync, "diverged");
    assert.equal(time.diagnostic.diff, 3600);
    assert.match(time.diagnostic.instruction, /Game World Time Integration/);
  });

  test("original Simple Calendar: used only when it works in the measurement, flagged as not certified", () => {
    const { time } = setup({ sc: (cal, game) => createSimpleCalendar(cal, game), active: [ID_SC_ORIGINAL] });
    assert.equal(time.provider.id, "sc-original");
    assert.match(time.diagnostic.note, /does not certify/);
  });

  test("Simple Calendar active with an incomplete API: native fallback without claiming sync", () => {
    const { time } = setup({ sc: (cal, game) => createSimpleCalendar(cal, game, { broken: true }), active: [ID_SC_REBORN] });
    assert.equal(time.provider.id, "native");
    assert.equal(time.diagnostic.sync, "unmeasurable");
  });

  test("calendar module disabled: native mode kept", () => {
    const { time } = setup({ sc: (cal, game) => createSimpleCalendar(cal, game), active: [] });
    assert.equal(time.provider.id, "native");
    assert.equal(time.diagnostic.sync, "notApplicable");
  });

  test("no trusted converter: explicit 3,600 s hours, no invented day", async () => {
    const cal = createCalendar();
    cal.months = { values: [] };
    const { game, time } = setup({ cal });
    assert.equal(time.provider.id, "hours");
    const srv = createServer();
    await publishWindow(srv, time, 126 * DAY, 132 * DAY);
    assert.equal(reading(srv.session("p", { gm: false }), time), "Estimated arrival · between 432 and 576 hours");
    assert.equal(time.format(game.time.worldTime), "world hour 2592.00");
  });

  test("explicit native preference ignores Simple Calendar", () => {
    const { time } = setup({ sc: (cal, game) => createSimpleCalendar(cal, game), active: [ID_SC_REBORN], pref: "native" });
    assert.equal(time.provider.id, "native");
  });

  test("native provider confirms its converter at the current instant", () => {
    assert.equal(new NativeProvider(createCalendar()).confirmConverter(123456789), true);
    const broken = createCalendar();
    broken.componentsToTime = () => 0;
    assert.equal(new NativeProvider(broken).confirmConverter(5000), false);
  });

  test("rendering uses the active provider's dates (Reborn)", async () => {
    const { time } = setup({ sc: (cal, game) => createSimpleCalendar(cal, game), active: [ID_SC_REBORN], worldTime: 125 * DAY });
    const srv = createServer();
    const gm = srv.session("gm", { gm: true });
    await gm.ctrl.savePrivate({ impact: 130 * DAY + 6 * 3600 });
    gm.ctrl.setDraft("exact");
    await gm.ctrl.applyToParty(time.now());
    const html = renderStrip(buildModel(gm.ctrl.published(), time.now(), time.fmt()), { id: "h" });
    assert.match(html, /Impact in 5 days 6 h/);
    assert.match(html, /Month 5 11, 0, 06:00/);
  });
});
