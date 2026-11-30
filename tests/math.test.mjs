import "./setup.mjs";
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { createServer, createCalendar, createGame, DAY } from "./fakes.mjs";
import { TimeAdapter } from "../scripts/foundry/time.mjs";
import { approachProgress, remainingStructure, readWindow, timeLeft, formatDuration, formatPercent } from "../scripts/core/math.mjs";
import { buildModel } from "../scripts/core/model.mjs";
import { renderStrip } from "../scripts/core/render.mjs";
import { buildProjection, isValidProjection } from "../scripts/core/projection.mjs";

const visible = (html) => html.replace(/<div class="dsl-scene"[\s\S]*?<\/div>\s*<button/, "<button").replace(/<[^>]+>/g, " ");
const S24 = { secDay: DAY, secHour: 3600, secMinute: 60 };

describe("formulas", () => {
  test("approach progress clamped to [0,1]", () => {
    assert.equal(approachProgress(50, 0, 100), 0.5);
    assert.equal(approachProgress(-10, 0, 100), 0);
    assert.equal(approachProgress(500, 0, 100), 1);
    assert.equal(approachProgress(50, 100, 100), null, "no division by zero");
    assert.equal(approachProgress(50, NaN, 100), null);
  });
  test("remaining structure is linear and deterministic", () => {
    assert.equal(remainingStructure(130, 130, 150), 100);
    assert.equal(remainingStructure(140, 130, 150), 50);
    assert.equal(remainingStructure(150, 130, 150), 0);
    assert.equal(remainingStructure(999, 130, 150), 0);
    assert.equal(remainingStructure(10, 130, 150), 100);
    assert.equal(remainingStructure(140, 150, 150), null);
  });
  test("the window rounds outwards (never narrows uncertainty)", () => {
    assert.deepEqual(readWindow(108 * DAY, 126 * DAY, 132 * DAY, DAY), { phase: "before", min: 18, max: 24 });
    assert.deepEqual(readWindow(108.5 * DAY, 126 * DAY, 132 * DAY, DAY), { phase: "before", min: 17, max: 24 });
    assert.equal(readWindow(128 * DAY, 126 * DAY, 132 * DAY, DAY).phase, "inside");
    assert.equal(readWindow(132 * DAY + 1, 126 * DAY, 132 * DAY, DAY).phase, "closed");
    assert.equal(readWindow(1, 5, 5, DAY), null);
    assert.equal(readWindow(1, 2, 5, 0), null);
  });
  test("time left is never negative", () => {
    assert.equal(timeLeft(200, 100), 0);
    assert.equal(timeLeft(NaN, 100), null);
  });
  test("duration and percentage formatting", () => {
    assert.equal(formatDuration(5 * DAY + 6 * 3600, S24), "5 days 6 h");
    assert.equal(formatDuration(DAY, S24), "1 day");
    assert.equal(formatDuration(-50, S24), "0 min");
    assert.equal(formatDuration(7200, { secDay: null }), "2.0 h");
    assert.equal(formatPercent(0.3), "<1");
    assert.equal(formatPercent(99.7), "99");
    assert.equal(formatPercent(50), "50");
  });
});

describe("post-impact: impact day 130, ejection day 150", () => {
  async function scenario() {
    const game = createGame({ cal: createCalendar(), worldTime: 130 * DAY });
    const time = new TimeAdapter({ game });
    const srv = createServer();
    const gm = srv.session("gm", { gm: true });
    await gm.ctrl.savePrivate({ impact: 130 * DAY, ejection: 150 * DAY });
    return { game, time, srv, gm };
  }
  test("100% on day 130, 50% on 140, 0% on 150 (threshold reached, no side effects)", async () => {
    const { game, time, srv, gm } = await scenario();
    gm.ctrl.setDraft("impact");
    assert.equal((await gm.ctrl.applyToParty(time.now())).ok, true);
    const pl = srv.session("p", { gm: false });
    const read = () => buildModel(pl.ctrl.published(), time.now(), time.fmt());
    assert.equal(read().main, "Remaining structure: 100% · ejection in 20 days");
    game.time.worldTime = 140 * DAY;
    assert.equal(read().main, "Remaining structure: 50% · ejection in 10 days");
    assert.equal(read().scene.pct, 50);
    game.time.worldTime = 150 * DAY;
    assert.equal(read().main, "Ejection threshold reached");
    const writes = srv.worldWrites.length;
    game.time.worldTime = 400 * DAY;
    assert.equal(read().main, "Ejection threshold reached");
    assert.equal(read().scene.pct, 0);
    assert.doesNotMatch(renderStrip(read(), {}), /dsl-stream"/, "empty structure: no plasma stream drawn");
    assert.equal(srv.worldWrites.length, writes, "the threshold triggers no publication, scene or announcement");
  });
  test("only the GM post-impact: party on Exact date receives neither ejection nor the new bar", async () => {
    const { time, srv, gm } = await scenario();
    await gm.ctrl.setGmMode("impact");
    gm.ctrl.setDraft("exact");
    await gm.ctrl.applyToParty(time.now());
    const pl = srv.session("p", { gm: false });
    assert.ok(!JSON.stringify(srv.world).includes(String(150 * DAY)));
    const html = renderStrip(buildModel(pl.ctrl.published(), time.now(), time.fmt()), { id: "h", open: true });
    assert.match(html, /Deadline reached · awaiting confirmation/);
    assert.doesNotMatch(html, /structure|ejection/i);
  });
  test("clock rewinds after publishing post-impact: frozen at 100%, marked, no negative count", async () => {
    const { game, time, srv, gm } = await scenario();
    gm.ctrl.setDraft("impact");
    await gm.ctrl.applyToParty(time.now());
    game.time.worldTime = 120 * DAY;
    const m = buildModel(srv.session("p", { gm: false }).ctrl.published(), time.now(), time.fmt());
    assert.equal(m.scene.pct, 100);
    assert.equal(m.seal, "before the configured impact");
    assert.equal(m.main, "Remaining structure: 100% · ejection in 20 days");
  });
  test("ejection given as a positive duration after impact", async () => {
    const { time, gm } = await scenario();
    await gm.ctrl.savePrivate({ ejectionMode: "duration", ejectionDuration: 20 * DAY, ejection: null });
    gm.ctrl.setDraft("impact");
    assert.equal((await gm.ctrl.applyToParty(time.now())).projection.data.ejection, 150 * DAY);
  });
});

describe("states without a reference", () => {
  const fmt = { date: (x) => `T${x}`, scale: S24 };
  test("Exact date: with a reference the stranglet moves; without one, date and countdown only", () => {
    const withRef = { v: 1, state: "exact", rev: 1, publishedAt: 0, data: { impact: 130 * DAY, origin: 100 * DAY } };
    const noRef = { v: 1, state: "exact", rev: 1, publishedAt: 0, data: { impact: 130 * DAY } };
    const a = buildModel(withRef, 115 * DAY, fmt);
    assert.equal(a.scene.stranglet.x, 0.5);
    assert.ok(buildModel(withRef, 120 * DAY, fmt).scene.stranglet.x > 0.5);
    const b = buildModel(noRef, 115 * DAY, fmt);
    assert.equal(b.scene.stranglet, null);
    assert.equal(b.main, "Impact in 15 days");
    assert.doesNotMatch(visible(renderStrip(b, { open: true })), /%/);
    assert.equal(buildModel(noRef, 131 * DAY, fmt).main, "Deadline reached · awaiting confirmation");
  });
  test("Forecast without reference: haze window, no scale, no stranglet position", () => {
    const m = buildModel({ v: 1, state: "forecast", rev: 1, publishedAt: 108 * DAY, revised: false, data: { start: 126 * DAY, end: 132 * DAY } }, 110 * DAY, fmt);
    const html = renderStrip(m, { open: true });
    assert.match(html, /dsl-window--haze/);
    assert.doesNotMatch(html, /dsl-stranglet|dsl-reticle/);
    assert.match(html, /time has passed, the forecast has not changed/);
  });
  test("No forecast: directional flow, no scale, position, percentage, date or countdown", () => {
    const m = buildModel({ v: 1, state: "none", rev: 1, publishedAt: 0, data: {} }, 5 * DAY, { scale: S24, date: () => "Month 3 5" });
    const html = renderStrip(m, { open: true });
    assert.match(html, /Solar approach · no arrival forecast/);
    assert.match(html, /dsl-flow/);
    assert.doesNotMatch(html, /dsl-stranglet|dsl-reticle|--fr/);
    assert.doesNotMatch(visible(html), /%|\bdays?\b|\d/);
  });
});

describe("robustness: no NaN, Infinity, division by zero or negative countdown", () => {
  const bad = [NaN, Infinity, -Infinity, null, undefined, "x", -1e15, 0, 1e15];
  const fmt = { date: (x) => `T${x}`, scale: S24 };
  test("malformed views and extreme instants", () => {
    const views = [];
    for (const a of bad) {
      for (const b of [0, 5 * DAY, NaN, -5]) {
        views.push({ private: true, state: "forecast", data: { start: a, end: b, origin: a }, pending: [] });
        views.push({ private: true, state: "exact", data: { impact: a, origin: b }, pending: [] });
        views.push({ private: true, state: "impact", data: { impact: a, ejection: b }, pending: [] });
      }
    }
    views.push({ private: true, state: "impact", data: { impact: 10, ejection: 10 }, pending: [] });
    for (const v of views) {
      for (const now of [0, 7 * DAY, -1e12, 1e12]) {
        const html = renderStrip(buildModel(v, now, fmt), { open: true });
        assert.doesNotMatch(html, /NaN|Infinity|undefined/, JSON.stringify(v));
        assert.doesNotMatch(visible(html), /(?:^|\s)-\d/, "negative countdown");
      }
    }
  });
  test("public projection rejects invalid data and fields outside the allow-list", () => {
    assert.equal(isValidProjection({ v: 1, state: "forecast", data: { start: 1, end: 2, impact: 3 } }), false);
    assert.equal(isValidProjection({ v: 1, state: "forecast", data: { start: NaN, end: 2 } }), false);
    assert.equal(isValidProjection({ v: 1, state: "xyz", data: {} }), false);
    assert.equal(buildProjection("forecast", { windowStart: 5, windowEnd: 5 }, { now: 0 }).ok, false);
  });
});
