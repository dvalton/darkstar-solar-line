import "./setup.mjs";
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { createCalendar, createGregorianCalendar, createSimpleCalendar, createGame, createServer, DAY } from "./fakes.mjs";
import { TimeAdapter, ID_SC_REBORN } from "../scripts/foundry/time.mjs";
import { CANON, canonEvents, canonPhysics, milestonesFromImpact, nextMilestone, gregorianAdd, formatGregorian, verifyGregorian, canonInstants, daysFromCivil, civilFromDays, distanceTicks, logPosition, distanceAt, LY, SUN_RADIUS } from "../scripts/core/canon.mjs";
import { buildModel } from "../scripts/core/model.mjs";
import { renderStrip } from "../scripts/core/render.mjs";

const when = (id) => formatGregorian(gregorianAdd(CANON.impact, canonEvents().find((e) => e.id === id).rel));

describe("hard-coded canon timeline", () => {
  test("canon dates: launch 2505-12-25, impact 2529-12-25 (8,766 days), ejection within 8–15 Jan 2530", () => {
    assert.equal(when("launch"), "2505-12-25 04:12:00");
    assert.equal(when("photosphere"), "2529-12-25 19:33:00");
    const ph = canonPhysics();
    assert.equal(Math.floor(ph.travelDays), 8766, "24 × 365 + 6 leap days");
    const ej = when("ejection");
    assert.equal(ej, "2530-01-11 18:00:00");
    assert.ok(ej >= "2530-01-08" && ej <= "2530-01-15 23:59:59", "two to three weeks after impact");
    assert.ok(ph.ejectionAfter >= 14 * DAY && ph.ejectionAfter <= 21 * DAY);
    assert.equal(formatGregorian(CANON.windowStart), "2529-01-01 00:00:00");
    assert.equal(formatGregorian(CANON.windowEnd), "2530-12-31 23:59:59", "window: 1 Jan 2529 to 31 Dec 2530");
  });
  test("computed crossings (23.96 ly, ≈0.99826 c)", () => {
    const ph = canonPhysics();
    assert.equal(ph.beta.toFixed(5), "0.99826");
    assert.equal(ph.gamma.toFixed(2), "16.96");
    assert.equal(when("oortOuter"), "2528-05-26 06:09:11");
    assert.equal(when("detection"), "2529-12-10 13:33:36");
    assert.equal(when("oortInner"), "2529-12-14 05:50:34");
    assert.equal(when("heliopause"), "2529-12-25 02:53:17");
    assert.equal(when("neptune"), "2529-12-25 15:22:31");
    assert.equal(when("jupiter"), "2529-12-25 18:49:41");
    assert.equal(when("earth"), "2529-12-25 19:24:42");
    assert.equal(when("mercury"), "2529-12-25 19:29:49");
  });
  test("events are chronological; approach milestones stop at the impact", () => {
    const ev = canonEvents();
    for (let i = 1; i < ev.length; i++) assert.ok(ev[i].rel >= ev[i - 1].rel, ev[i].id);
    const list = milestonesFromImpact(1e9);
    assert.equal(list.at(-1).id, "photosphere");
    assert.equal(list.at(-1).at, 1e9);
  });
  test("next milestone skips launch and impact", () => {
    const impact = 1e9;
    assert.equal(nextMilestone(impact - 20 * DAY, impact).id, "detection");
    assert.equal(nextMilestone(impact - 3600, impact).id, "jupiter");
    assert.equal(nextMilestone(impact - 1, impact), null);
  });
  test("log distance scale spreads the crossings across the bar", () => {
    const ticks = distanceTicks(0, 1e9);
    const xs = Object.fromEntries(ticks.map((k) => [k.id, Math.round(k.x * 1000) / 1000]));
    assert.deepEqual(xs, { oortOuter: 0.139, oortInner: 0.338, heliopause: 0.482, kuiper: 0.526, neptune: 0.552, jupiter: 0.642, earth: 0.726, mercury: 0.774 });
    assert.equal(logPosition(23.96 * LY), 0);
    assert.equal(logPosition(SUN_RADIUS), 1);
    assert.equal(distanceAt(1e9, 1e9), SUN_RADIUS);
    assert.ok(logPosition(distanceAt(1e9 - 3600, 1e9)) < xs.jupiter, "one hour out: still outside Jupiter's orbit (crossed 43 min out)");
    assert.ok(logPosition(distanceAt(1e9 - 1800, 1e9)) > xs.jupiter, "30 min out: inside Jupiter's orbit");
  });
  test("Gregorian helpers round trip", () => {
    for (const z of [-1000000, 0, 195000, 205000]) {
      const c = civilFromDays(z);
      assert.equal(daysFromCivil(c.year, c.month, c.day), z);
    }
  });
});

describe("canon → world time", () => {
  test("Gregorian native calendar: verified, every canon event converts exactly", () => {
    const time = new TimeAdapter({ game: createGame({ cal: createGregorianCalendar() }) });
    assert.equal(verifyGregorian(time.provider).ok, true);
    const c = canonInstants({ provider: time.provider });
    assert.equal(c.gregorian, true);
    const comp = (x) => formatGregorian(time.provider.components(x));
    assert.equal(comp(c.origin), "2505-12-25 04:12:00");
    assert.equal(comp(c.impact), "2529-12-25 19:33:00");
    assert.equal(comp(c.ejection), "2530-01-11 18:00:00");
    assert.equal(comp(c.windowStart), "2529-01-01 00:00:00");
    assert.equal(comp(c.windowEnd), "2530-12-31 23:59:59");
  });
  test("Simple Calendar Reborn on a Gregorian calendar: verified too", () => {
    const cal = createGregorianCalendar();
    const game = createGame({ cal, active: [ID_SC_REBORN] });
    const time = new TimeAdapter({ game, SimpleCalendar: createSimpleCalendar(cal, game) });
    assert.equal(time.provider.id, "sc-reborn");
    assert.equal(canonInstants({ provider: time.provider }).gregorian, true);
  });
  test("Simple Calendar Reborn's current-year leap clamp (world in 2026) is worked around", () => {
    const cal = createGregorianCalendar();
    const game = createGame({ cal, active: [ID_SC_REBORN], worldTime: Date.UTC(2026, 11, 1, 0, 2, 7) / 1000 });
    const time = new TimeAdapter({ game, SimpleCalendar: createSimpleCalendar(cal, game, { currentYearLeapBug: true }) });
    assert.equal(time.provider.id, "sc-reborn");
    const leapDay = time.provider.toInstant({ year: 2508, month: 2, day: 29, hour: 6 });
    assert.equal(leapDay.ok, true);
    assert.deepEqual(time.provider.components(leapDay.t), { year: 2508, month: 2, day: 29, hour: 6, minute: 0, second: 0 });
    assert.equal(time.provider.toInstant({ year: 2505, month: 2, day: 29 }).ok, false, "29 Feb of a common year is still rejected");
    const g = verifyGregorian(time.provider);
    assert.equal(g.ok, true, g.reason);
    const c = canonInstants({ provider: time.provider });
    assert.equal(formatGregorian(time.provider.components(c.impact)), "2529-12-25 19:33:00");
  });
  test("non-Gregorian calendars need a launch anchor; events then follow in elapsed seconds", () => {
    for (const cal of [createCalendar(), createCalendar({ hoursPerDay: 30 })]) {
      const time = new TimeAdapter({ game: createGame({ cal }) });
      assert.equal(canonInstants({ provider: time.provider }).ok, false);
      const c = canonInstants({ provider: time.provider, launchAnchor: 1000 * DAY });
      assert.equal(c.ok, true);
      assert.equal(c.impact - c.origin, canonPhysics().travel);
    }
  });
  test("a calendar with a wrong leap rule is refused", () => {
    const cal = createGregorianCalendar();
    cal.isLeapYear = () => false;
    assert.equal(verifyGregorian(new TimeAdapter({ game: createGame({ cal }) }).provider).ok, false);
  });
});

describe("canon mode in the controller and the HUD", () => {
  function setup(now) {
    const game = createGame({ cal: createGregorianCalendar() });
    const time = new TimeAdapter({ game });
    const canon = (stored) => canonInstants({ provider: time.provider, launchAnchor: stored?.canonAnchor ?? null });
    const c = canon(null);
    game.time.worldTime = typeof now === "function" ? now(c) : now;
    const srv = createServer();
    const gm = srv.session("gm", { gm: true, canon });
    return { game, time, srv, gm, c };
  }

  test("with an empty schedule the canon is used by default; every state is publishable at the right time", async () => {
    const { gm, c, game } = setup((c) => c.impact + 5 * DAY);
    const p = gm.ctrl.privateSchedule();
    assert.equal(p.impact, c.impact);
    assert.equal(p.windowStart, c.windowStart);
    assert.equal(p.ejection, c.ejection);
    for (const s of ["none", "forecast", "exact", "impact"]) {
      gm.ctrl.setDraft(s);
      assert.equal((await gm.ctrl.applyToParty(game.time.worldTime)).ok, true, s);
    }
  });

  test("canon always overrides stored dates (they are hard-coded)", async () => {
    const { gm, c } = setup(0);
    await gm.ctrl.savePrivate({ impact: 12345 * DAY });
    assert.equal(gm.ctrl.privateSchedule().impact, c.impact);
  });

  test("Forecast in 2529 (canon window = all of 2529 and 2530)", async () => {
    const { gm, c, time } = setup((c) => c.windowStart - 30 * DAY);
    gm.ctrl.setDraft("forecast");
    await gm.ctrl.applyToParty(time.now());
    assert.equal(buildModel(gm.ctrl.published(), time.now(), time.fmt()).main, "Estimated arrival · between 30 and 760 days");
    void c;
  });

  test("Exact date with milestones: log distance bar with labelled ticks, next milestone highlighted", async () => {
    const { gm, c, time, srv } = setup((c) => c.impact - 20 * 3600);
    gm.ctrl.setDraft("exact");
    await gm.ctrl.applyToParty(time.now());
    assert.equal(srv.world.public.milestones, true, "milestones on by default with the canon");
    const m = buildModel(gm.ctrl.published(), time.now(), time.fmt());
    assert.equal(m.main, "Impact in 20 h");
    assert.match(m.sub, /^25 December 2529, 19:33 · Next: Heliopause · enters the Solar System in 3 h 20 min/);
    assert.equal(m.scene.scale, "log");
    const html = renderStrip(m, { open: true });
    for (const label of ["Oort", "Inner Oort", "Heliopause", "Nep", "Jup", "Earth", "Merc"]) assert.ok(html.includes(`>${label}<`), label);
    assert.match(html, /dsl-mtick dsl-mtick--next" style="--x:0.482"/);
    assert.match(html, /dsl-mtick dsl-mtick--passed" style="--x:0.338"/);
    assert.match(html, /AU from the Sun/);
    assert.ok(m.scene.stranglet.x > 0.338 && m.scene.stranglet.x < 0.482, "between the inner Oort cloud and the heliopause");
    assert.ok(!JSON.stringify(srv.world).includes(String(c.ejection)), "ejection never leaves on Exact date");
  });

  test("post-impact with the canon: 100% at impact, threshold at the canon ejection", async () => {
    const { gm, c, time, game } = setup((c) => c.impact);
    gm.ctrl.setDraft("impact");
    await gm.ctrl.applyToParty(time.now());
    assert.equal(buildModel(gm.ctrl.published(), time.now(), time.fmt()).main, "Remaining structure: 100% · ejection in 16 days 22 h");
    game.time.worldTime = c.ejection;
    assert.equal(buildModel(gm.ctrl.published(), time.now(), time.fmt()).main, "Ejection threshold reached");
  });
});
