import "./setup.mjs";
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { createCalendar, createGregorianCalendar, createSimpleCalendar, createGame, createServer, DAY } from "./fakes.mjs";
import { TimeAdapter, ID_SC_REBORN } from "../scripts/foundry/time.mjs";
import { CANON, canonOffsets, canonPhysics, milestonesFromImpact, nextMilestone, gregorianAdd, formatGregorian, verifyGregorian, canonSchedule, daysFromCivil, civilFromDays } from "../scripts/core/canon.mjs";
import { buildModel } from "../scripts/core/model.mjs";

const at = (id) => formatGregorian(gregorianAdd(CANON.launch, canonOffsets()[0].before - canonOffsets().find((m) => m.id === id).before));

describe("canon physics (23.87 ly, 0.998 c, launched 2505-12-25 00:00 UTC)", () => {
  test("key instants in the Sun's frame", () => {
    assert.equal(at("launch"), "2505-12-25 00:00:00");
    assert.equal(at("oortOuter"), "2528-04-25 06:43:32");
    assert.equal(at("detection"), "2529-11-07 12:25:12");
    assert.equal(at("oortInner"), "2529-11-13 09:58:02");
    assert.equal(at("heliopause"), "2529-11-24 07:04:51");
    assert.equal(at("neptune"), "2529-11-24 19:34:16");
    assert.equal(at("earth"), "2529-11-24 23:36:31");
    assert.equal(at("photosphere"), "2529-11-24 23:44:49");
    const ph = canonPhysics();
    assert.equal(ph.gamma.toFixed(2), "15.82");
    assert.equal(ph.travelYears.toFixed(3), "23.918");
    assert.equal(ph.properYears.toFixed(2), "1.51");
  });
  test("milestones are chronological and end at the impact", () => {
    const list = milestonesFromImpact(1_000_000_000);
    for (let i = 1; i < list.length; i++) assert.ok(list[i].at >= list[i - 1].at, list[i].id);
    assert.equal(list.at(-1).id, "photosphere");
    assert.equal(list.at(-1).at, 1_000_000_000);
  });
  test("next milestone skips launch and impact", () => {
    const impact = 1_000_000_000;
    assert.equal(nextMilestone(impact - 30 * DAY, impact).id, "detection");
    assert.equal(nextMilestone(impact - 3600, impact).id, "jupiter");
    assert.equal(nextMilestone(impact - 1, impact), null);
  });
  test("proleptic Gregorian helpers round trip", () => {
    for (const z of [-1000000, 0, 195000, 205000]) {
      const c = civilFromDays(z);
      assert.equal(daysFromCivil(c.year, c.month, c.day), z);
    }
  });
});

describe("Gregorian verification of the active calendar", () => {
  test("native Gregorian calendar: verified, canon anchored on 2505-12-25", () => {
    const game = createGame({ cal: createGregorianCalendar() });
    const time = new TimeAdapter({ game });
    const g = verifyGregorian(time.provider);
    assert.equal(g.ok, true, g.reason);
    assert.deepEqual(time.provider.components(g.anchor), { year: 2505, month: 12, day: 25, hour: 0, minute: 0, second: 0 });
    const s = canonSchedule({ provider: time.provider });
    assert.equal(s.gregorian, true);
    const c = time.provider.components(s.impact);
    assert.deepEqual(c, { year: 2529, month: 11, day: 24, hour: 23, minute: 44, second: 49 });
  });
  test("Simple Calendar Reborn on a Gregorian calendar: verified too", () => {
    const cal = createGregorianCalendar();
    const game = createGame({ cal, active: [ID_SC_REBORN] });
    const time = new TimeAdapter({ game, SimpleCalendar: createSimpleCalendar(cal, game) });
    assert.equal(time.provider.id, "sc-reborn");
    assert.equal(verifyGregorian(time.provider).ok, true);
  });
  test("non-Gregorian calendars are refused; the GM's reference becomes the anchor", () => {
    for (const cal of [createCalendar(), createCalendar({ hoursPerDay: 30 })]) {
      const time = new TimeAdapter({ game: createGame({ cal }) });
      assert.equal(verifyGregorian(time.provider).ok, false);
      assert.equal(canonSchedule({ provider: time.provider }).ok, false);
      const s = canonSchedule({ provider: time.provider, origin: 1000 * DAY });
      assert.equal(s.ok, true);
      assert.equal(s.impact - s.origin, canonOffsets()[0].before);
    }
  });
  test("a calendar with a wrong leap rule is refused", () => {
    const cal = createGregorianCalendar();
    cal.isLeapYear = () => false; // never leap
    const time = new TimeAdapter({ game: createGame({ cal }) });
    assert.equal(verifyGregorian(time.provider).ok, false);
  });
});

describe("milestones in the HUD", () => {
  test("Exact date shows the next canon milestone only when the GM published it", async () => {
    const game = createGame({ cal: createGregorianCalendar() });
    const time = new TimeAdapter({ game });
    const s = canonSchedule({ provider: time.provider });
    game.time.worldTime = s.impact - 20 * 3600; // 20 h before impact
    const srv = createServer();
    const gm = srv.session("gm", { gm: true });
    await gm.ctrl.savePrivate({ origin: s.origin, impact: s.impact, showMilestones: false });
    gm.ctrl.setDraft("exact");
    await gm.ctrl.applyToParty(time.now());
    const pl = srv.session("p", { gm: false });
    assert.doesNotMatch(buildModel(pl.ctrl.published(), time.now(), time.fmt()).sub, /Next:/);
    await gm.ctrl.savePrivate({ showMilestones: true });
    gm.ctrl.setDraft("exact");
    await gm.ctrl.applyToParty(time.now());
    const m = buildModel(pl.ctrl.published(), time.now(), time.fmt());
    assert.equal(m.main, "Impact in 20 h");
    assert.match(m.sub, /Next: Heliopause · enters the Solar System in 3 h 20 min/);
    assert.match(m.sub, /^24 November 2529, 23:44/);
  });
});
