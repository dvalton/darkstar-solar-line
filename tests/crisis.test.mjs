import { describe, test } from "node:test";
import assert from "node:assert/strict";
import "./setup.mjs";
import { validatePack, bandOf, levelOf, clampMetric, buildCrisisProjection, buildFreemanProjection, isValidCrisisProjection, isValidFreemanProjection } from "../scripts/core/crisis.mjs";
import { renderBoard } from "../scripts/core/board.mjs";
import { createServer } from "./fakes.mjs";
import { samplePack } from "./sample-pack.mjs";

const pack = () => validatePack(samplePack()).pack;

describe("content pack", () => {
  test("valid sample pack is accepted", () => {
    const r = validatePack(samplePack());
    assert.equal(r.ok, true, r.errors.join(" "));
  });
  test("bad packs are rejected with reasons", () => {
    assert.equal(validatePack(null).ok, false);
    assert.equal(validatePack({ format: "other" }).ok, false);
    const bad = samplePack();
    bad.crisis.consequences[0].metric = "nope";
    const r = validatePack(bad);
    assert.equal(r.ok, false);
    assert.ok(r.errors.length > 0);
  });
});

describe("bands and levels", () => {
  const p = pack();
  const morale = p.crisis.metrics[0];
  const queue = p.crisis.metrics[1];
  test("high-is-better bands are inclusive at the threshold", () => {
    assert.equal(bandOf(morale, 75).name, "Nominal");
    assert.equal(bandOf(morale, 74.9).name, "Strained");
    assert.equal(bandOf(morale, 50).name, "Strained");
    assert.equal(bandOf(morale, 24).name, "Failing");
  });
  test("low-is-better bands", () => {
    assert.equal(bandOf(queue, 7).name, "Nominal");
    assert.equal(bandOf(queue, 8).name, "Strained");
    assert.equal(bandOf(queue, 300).name, "Failing");
  });
  test("consequence levels escalate with the metric", () => {
    const c = p.crisis.consequences[0];
    assert.equal(levelOf(c, 50).level, 0);
    assert.equal(levelOf(c, 49).level, 1);
    assert.equal(levelOf(c, 10).level, 2);
  });
  test("values are clamped to the metric range", () => {
    assert.equal(clampMetric(morale, 140), 100);
    assert.equal(clampMetric(morale, -3), 0);
  });
});

describe("secrecy of the public projections", () => {
  test("crisis: GM notes never leave; unrevealed mechanics are [Unknown]", () => {
    const p = pack();
    const proj = buildCrisisProjection(p, { values: { morale: 30 } }, { now: 10 });
    const json = JSON.stringify(proj);
    assert.ok(isValidCrisisProjection(proj));
    assert.ok(!json.includes("SAMPLE-GM-NOTE"));
    assert.ok(!json.includes("SAMPLE-HIDDEN-TEXT"));
    const c = proj.consequences.find((x) => x.id === "low-morale");
    assert.equal(c.state, "In effect");
    assert.equal(c.revealed, false);
    const html = renderBoard({ crisis: proj, freeman: null, reports: [], tab: "crisis" });
    assert.match(html, /\[Unknown\]/);
    assert.match(html, /Low Morale/);
    const shown = buildCrisisProjection(p, { values: { morale: 30 }, reveal: { "low-morale": true } }, { now: 10 });
    assert.match(renderBoard({ crisis: shown, freeman: null, reports: [], tab: "crisis" }), /SAMPLE-HIDDEN-TEXT/);
  });
  test("freeman locked: nothing but the teaser", () => {
    const proj = buildFreemanProjection(pack(), { unlocked: false, reveal: { k1: true } }, { now: 1 });
    assert.ok(isValidFreemanProjection(proj));
    assert.deepEqual(Object.keys(proj).sort(), ["publishedAt", "rev", "teaser", "unlocked", "v"]);
    const html = renderBoard({ crisis: null, freeman: proj, reports: [], tab: "freeman" });
    assert.match(html, /You have heard this before somewhere/);
    assert.doesNotMatch(html, /SAMPLE-/);
  });
  test("freeman unlocked: only revealed items carry text", () => {
    const proj = buildFreemanProjection(pack(), { unlocked: true, reveal: { b1: true } }, { now: 1 });
    const json = JSON.stringify(proj);
    assert.ok(json.includes("SAMPLE-CRUMB-TEXT"));
    assert.ok(!json.includes("SAMPLE-KEY"));
    assert.ok(!json.includes("SAMPLE-GM-NOTE"));
    const html = renderBoard({ crisis: null, freeman: proj, reports: [], tab: "freeman" });
    assert.match(html, /SAMPLE-CRUMB-NAME/);
    assert.match(html, /\[Unknown\]/);
  });
  test("pack lives only in the GM's private storage; players get nothing until publish", async () => {
    const srv = createServer();
    const gm = srv.session("gm", { gm: true });
    const pl = srv.session("p", { gm: false });
    await gm.ctrl.importPack(samplePack());
    await gm.ctrl.setMetric("morale", 20);
    await gm.ctrl.setFreemanReveal("k1", true);
    assert.equal(pl.ctrl.crisisPublished(), null);
    assert.equal(pl.ctrl.freemanPublished(), null);
    assert.ok(!JSON.stringify(srv.world).includes("SAMPLE-"));
    await gm.ctrl.publishCrisis(5);
    await gm.ctrl.publishFreeman(5);
    assert.equal(pl.ctrl.crisisPublished().metrics[0].value, 20);
    assert.equal(pl.ctrl.freemanPublished().unlocked, false);
    assert.ok(!JSON.stringify(srv.world).includes("SAMPLE-"));
    await assert.rejects(() => pl.ctrl.setMetric("morale", 90));
  });
  test("history keeps the last published values for the trend", async () => {
    const srv = createServer();
    const gm = srv.session("gm", { gm: true });
    await gm.ctrl.importPack(samplePack());
    for (const v of [70, 60, 40]) {
      await gm.ctrl.setMetric("morale", v);
      await gm.ctrl.publishCrisis(v);
    }
    const pub = gm.ctrl.crisisPublished();
    assert.deepEqual(pub.history.morale, [70, 60, 40]);
    assert.match(renderBoard({ crisis: pub, freeman: null, reports: [], tab: "crisis" }), /dsl-trend--worse/);
  });
});
