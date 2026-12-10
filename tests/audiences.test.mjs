import { renderCrisisBoard } from "../scripts/core/board.mjs";
import "./setup.mjs";
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { createServer, createCalendar, createGame, DAY } from "./fakes.mjs";
import { TimeAdapter } from "../scripts/foundry/time.mjs";
import { STATES } from "../scripts/core/math.mjs";
import { PUBLIC_FIELDS } from "../scripts/core/projection.mjs";
import { buildModel } from "../scripts/core/model.mjs";
import { renderStrip } from "../scripts/core/render.mjs";

// Demonstration instants for tests ONLY (all distinct so they can be searched by value).
const ORIGIN = 100 * DAY + 7;
const W_START = 126 * DAY;
const W_END = 132 * DAY;
const IMPACT = 130 * DAY + 11;
const EJECTION = 150 * DAY + 13;
const PRIVATE = { origin: ORIGIN, originDisclosable: false, windowStart: W_START, windowEnd: W_END, impact: IMPACT, ejectionMode: "instant", ejection: EJECTION };

function env(now) {
  const game = createGame({ cal: createCalendar(), worldTime: now });
  return { game, time: new TimeAdapter({ game, preference: () => "auto" }) };
}
const playerScreen = (s, time) => renderStrip(buildModel(s.ctrl.published(), time.now(), time.fmt()), { id: "hud" });
const gmScreen = (s, time) => renderStrip(buildModel(s.ctrl.gmView(time.now()), time.now(), time.fmt()), { id: "hud" });
async function gmWithSchedule(srv) {
  const gm = srv.session("gm", { gm: true });
  await gm.ctrl.savePrivate(PRIVATE);
  return gm;
}

describe("two independent selectors", () => {
  test("party on Forecast; GM cycles the four private modes: player screen, data and notifications unchanged", async () => {
    const srv = createServer();
    const { time } = env(108 * DAY);
    const gm = await gmWithSchedule(srv);
    const pl = srv.session("player", { gm: false });
    gm.ctrl.setDraft("forecast");
    assert.equal((await gm.ctrl.applyToParty(time.now())).ok, true);
    const before = playerScreen(pl, time);
    const data = JSON.stringify(srv.world);
    const notes = pl.received.length;
    assert.match(before, /Estimated arrival · between 18 and 24 days/);
    for (const mode of [...STATES, ...[...STATES].reverse()]) {
      await gm.ctrl.setGmMode(mode);
      assert.equal(gm.ctrl.gmView(time.now()).state, mode);
      assert.equal(playerScreen(pl, time), before, `player screen unchanged with GM on ${mode}`);
      assert.equal(JSON.stringify(srv.world), data, "nothing written to shared storage");
      assert.equal(pl.received.length, notes, "no notification to the player");
    }
    assert.equal(pl.ctrl.privateSchedule(), null);
    assert.equal(pl.ctrl.gmView(time.now()), null);
  });

  test("choosing a draft does not publish; only Apply publishes; Cancel discards", async () => {
    const srv = createServer();
    const { time } = env(108 * DAY);
    const gm = await gmWithSchedule(srv);
    const pl = srv.session("player", { gm: false });
    gm.ctrl.setDraft("forecast");
    assert.equal(srv.world.public, null);
    assert.equal(playerScreen(pl, time), "", "first activation: nothing revealed before the first publication");
    const preview = gm.ctrl.preview(time.now());
    const previewHTML = renderStrip(buildModel(preview.projection, time.now(), time.fmt()), { id: "hud" });
    gm.ctrl.cancelDraft();
    assert.equal(gm.ctrl.draft(), null);
    assert.equal(srv.world.public, null);
    gm.ctrl.setDraft("forecast");
    await gm.ctrl.applyToParty(time.now());
    assert.equal(playerScreen(pl, time), previewHTML, "the preview is exactly what the party receives");
    assert.equal(srv.worldWrites.filter((w) => w.k === "public").length, 1);
  });

  test("16 GM × party combinations (parametrised)", async (t) => {
    for (const gmMode of STATES) {
      for (const party of STATES) {
        await t.test(`GM=${gmMode} / party=${party}`, async () => {
          const srv = createServer();
          const { time } = env(135 * DAY);
          const gm = await gmWithSchedule(srv);
          const pl = srv.session("player", { gm: false });
          await gm.ctrl.setGmMode(gmMode);
          gm.ctrl.setDraft(party);
          const r = await gm.ctrl.applyToParty(time.now());
          assert.equal(r.ok, true, JSON.stringify(r.errors));
          const snap = JSON.stringify(srv.world);
          await gm.ctrl.setGmMode(STATES[(STATES.indexOf(gmMode) + 1) % 4]);
          await gm.ctrl.setGmMode(gmMode);
          assert.equal(JSON.stringify(srv.world), snap);
          assert.equal(gm.ctrl.gmView(time.now()).state, gmMode);
          const pub = pl.ctrl.published();
          assert.equal(pub.state, party);
          for (const k of Object.keys(pub.data)) assert.ok(PUBLIC_FIELDS[party].includes(k), `field ${k} not allowed in ${party}`);
          const json = JSON.stringify(srv.world);
          assert.ok(!json.includes("gmMode") && !json.includes("private"), "GM mode is never published");
          assert.ok(!json.includes(String(ORIGIN)), "a non-disclosable origin never leaves");
          if (party !== "impact") assert.ok(!json.includes(String(EJECTION)), "ejection only leaves post-impact");
          if (party === "forecast" || party === "none") assert.ok(!json.includes(String(IMPACT)), "exact date does not leave");
          if (party === "none") assert.deepEqual(pub.data, {});
          const screen = playerScreen(pl, time);
          if (party === "impact") assert.match(screen, /Solar structure state/);
          else assert.doesNotMatch(screen, /Solar structure state|ejection/i);
          pl.close();
          assert.equal(playerScreen(srv.session("player", { gm: false }), time), screen, "player reload gives the same screen");
        });
      }
    }
  });

  test("GM = Impact occurred / party = Forecast, and the reverse", async () => {
    const { time } = env(135 * DAY);
    for (const [gmMode, party, gmRe, plRe] of [
      ["impact", "forecast", /Solar structure state/, /Window closed · unconfirmed/],
      ["forecast", "impact", /Window closed/, /Solar structure state/]
    ]) {
      const srv = createServer();
      const gm = await gmWithSchedule(srv);
      const pl = srv.session("p", { gm: false });
      gm.ctrl.setDraft(party);
      await gm.ctrl.applyToParty(time.now());
      await gm.ctrl.setGmMode(gmMode);
      assert.match(gmScreen(gm, time), gmRe);
      assert.match(playerScreen(pl, time), plRe);
    }
  });

  test("editing private dates does not revise what the party already received; republishing marks a revision", async () => {
    const srv = createServer();
    const { time } = env(108 * DAY);
    const gm = await gmWithSchedule(srv);
    const pl = srv.session("p", { gm: false });
    gm.ctrl.setDraft("forecast");
    await gm.ctrl.applyToParty(time.now());
    const before = playerScreen(pl, time);
    await gm.ctrl.savePrivate({ windowStart: 140 * DAY, windowEnd: 145 * DAY });
    assert.equal(playerScreen(pl, time), before);
    gm.ctrl.setDraft("forecast");
    const r = await gm.ctrl.applyToParty(time.now());
    assert.equal(r.projection.revised, true);
    assert.equal(r.projection.rev, 2);
    const html = playerScreen(pl, time);
    assert.match(html, /between 32 and 37 days/);
    assert.match(html, /Forecast revised/);
  });

  test("time passing and thresholds never change any audience's selected state", async () => {
    const srv = createServer();
    const e = env(108 * DAY);
    const gm = await gmWithSchedule(srv);
    await gm.ctrl.setGmMode("impact");
    gm.ctrl.setDraft("exact");
    await gm.ctrl.applyToParty(e.time.now());
    for (const d of [129, 130, 131, 150, 400, 10]) {
      e.game.time.worldTime = d * DAY;
      assert.equal(gm.ctrl.gmMode(), "impact");
      assert.equal(gm.ctrl.published().state, "exact");
    }
  });

  test("“Impact occurred” cannot be published before the impact, but the private preview can", async () => {
    const srv = createServer();
    const { time } = env(120 * DAY);
    const gm = await gmWithSchedule(srv);
    gm.ctrl.setDraft("impact");
    const r = await gm.ctrl.applyToParty(time.now());
    assert.equal(r.ok, false);
    assert.equal(r.errors[0].field, "impact");
    assert.match(r.errors[0].message, /cannot be published before/);
    assert.equal(srv.world.public, null);
    await gm.ctrl.setGmMode("impact");
    const m = buildModel(gm.ctrl.gmView(time.now()), time.now(), time.fmt());
    assert.equal(m.seal, "Preview · impact not yet reached");
    assert.equal(m.scene.pct, 100);
  });

  test("missing required fields block publication and name the field", async () => {
    const srv = createServer();
    const gm = srv.session("gm", { gm: true });
    await gm.ctrl.savePrivate({ windowStart: 126 * DAY });
    gm.ctrl.setDraft("forecast");
    assert.deepEqual((await gm.ctrl.applyToParty(108 * DAY)).errors.map((e) => e.field), ["windowEnd"]);
    gm.ctrl.setDraft("exact");
    assert.deepEqual((await gm.ctrl.applyToParty(108 * DAY)).errors.map((e) => e.field), ["impact"]);
    gm.ctrl.setDraft("none");
    assert.equal((await gm.ctrl.applyToParty(108 * DAY)).ok, true, "a partial form is fine for states that do not need it");
    await gm.ctrl.savePrivate({ impact: 130 * DAY, ejection: 120 * DAY });
    gm.ctrl.setDraft("impact");
    assert.deepEqual((await gm.ctrl.applyToParty(135 * DAY)).errors.map((e) => e.field), ["ejection"]);
  });

  test("the approach reference only leaves when marked disclosable; milestones flag only on Exact date", async () => {
    const srv = createServer();
    const gm = srv.session("gm", { gm: true });
    await gm.ctrl.savePrivate({ ...PRIVATE, originDisclosable: true, showMilestones: true });
    gm.ctrl.setDraft("forecast");
    const r = await gm.ctrl.applyToParty(108 * DAY);
    assert.deepEqual(Object.keys(r.projection.data).sort(), ["end", "origin", "start"]);
    assert.equal(r.projection.milestones, undefined);
    gm.ctrl.setDraft("exact");
    const r2 = await gm.ctrl.applyToParty(108 * DAY);
    assert.deepEqual(Object.keys(r2.projection.data).sort(), ["impact", "origin"]);
    assert.equal(r2.projection.milestones, true);
  });

  test("late login without GM: player reads the last public version recomputed for now", async () => {
    const srv = createServer();
    const e = env(108 * DAY);
    const gm = await gmWithSchedule(srv);
    gm.ctrl.setDraft("forecast");
    await gm.ctrl.applyToParty(e.time.now());
    gm.close();
    e.game.time.worldTime = 113 * DAY;
    const late = srv.session("late", { gm: false });
    assert.match(playerScreen(late, e.time), /between 13 and 19 days/);
    assert.equal(late.received.length, 0, "no replay of old events");
  });

  test("field reports: only published signals reach players, and they can be withdrawn", async () => {
    const srv = createServer();
    const gm = srv.session("gm", { gm: true });
    const pl = srv.session("p", { gm: false });
    assert.equal(pl.ctrl.dscPublic().signals.length, 0);
    await gm.ctrl.publishSignal("The dock crew awaits second authorisation");
    const d = pl.ctrl.dscPublic();
    assert.deepEqual(d.signals.map((s) => s.text), ["The dock crew awaits second authorisation"]);
    const html = renderCrisisBoard({ crisis: null, reports: d.signals });
    assert.match(html, /second authorisation/);
    await gm.ctrl.withdrawSignal(d.signals[0].id);
    assert.equal(pl.ctrl.dscPublic().signals.length, 0);
  });

});

test("the strip names the stranglet only once an exact date is published", () => {
  const fmt = { date: (x) => String(x), dateTime: (x) => String(x), duration: (x) => String(x), au: (x) => String(x), ly: (x) => String(x) };
  const text = (view) => { const m = buildModel(view, 1000, fmt); return `${m.sceneText} ${renderStrip(m, { id: "hud" })}`; };
  for (const v of [
    { v: 1, state: "none", data: {} },
    { v: 1, state: "forecast", data: { start: 2000, end: 5000 } },
    { v: 1, state: "forecast", data: { start: 2000, end: 5000, origin: 0 } }
  ]) assert.ok(!/stranglet/i.test(text(v).replace(/dsl-stranglet[\w-]*/g, "")), v.state);
  assert.match(buildModel({ v: 1, state: "exact", data: { impact: 5000 } }, 1000, fmt).sceneText, /^Stranglet/);
});
