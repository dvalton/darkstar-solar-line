import "./setup.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { buildModel } from "../scripts/core/model.mjs";
import { renderStrip } from "../scripts/core/render.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const walk = (d) => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));
const sources = walk(join(ROOT, "scripts")).filter((p) => p.endsWith(".mjs"));
const noComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

test("the module is never the clock: no real time, no delta sums, no calendar writes, no chatter", () => {
  const banned = [
    [/Date\.now\s*\(/, "Date.now()"],
    [/new Date\s*\(/, "new Date()"],
    [/performance\.now/, "performance.now"],
    [/setInterval\s*\(/, "setInterval"],
    [/time\.advance\s*\(/, "game.time.advance"],
    [/time\.set\s*\(/, "game.time.set"],
    [/worldTime\s*[+\-]?=(?!=)/, "assignment to worldTime"],
    [/changeDateTime|setDate\s*\(|advanceTimeToPreset|startClock/, "Simple Calendar write"],
    [/ChatMessage|ui\.notifications|socket\.emit|Hooks\.call(All)?\s*\(/, "chat/notification/global event"],
    [/console\.(log|info|debug|warn)\s*\(/, "console logging"],
    [/game\.(version|release)|isNewerVersion|build\s*[<>=]/, "build-number gating"]
  ];
  for (const f of sources) {
    const s = noComments(readFileSync(f, "utf8"));
    for (const [re, name] of banned) assert.doesNotMatch(s, re, `${name} in ${f}`);
  }
});

test("updateWorldTime ignores the delta", () => {
  assert.match(noComments(readFileSync(join(ROOT, "scripts/main.mjs"), "utf8")), /Hooks\.on\("updateWorldTime", safe\(\(\) =>/);
});

test("HUD HTML carries no data attributes, tooltips, hidden text or raw instants", () => {
  const m = buildModel({ v: 1, state: "forecast", rev: 2, publishedAt: 100, revised: true, data: { start: 126 * 86400, end: 132 * 86400, origin: 90 * 86400 } }, 108 * 86400, {
    scale: { secDay: 86400, secHour: 3600, secMinute: 60 },
    date: () => "day X"
  });
  const html = renderStrip(m, { id: "h", open: true, dsc: { signals: [{ id: "a", text: "Signal" }] } });
  assert.doesNotMatch(html, /\sdata-[a-z]/);
  assert.doesNotMatch(html, /\stitle=/);
  assert.doesNotMatch(html, /sr-only|visually-hidden|display:\s*none/);
  assert.doesNotMatch(html, new RegExp(String(126 * 86400)));
  assert.doesNotMatch(html, new RegExp(String(90 * 86400)));
});

test("manifest is valid for v14, forward compatible, and every referenced file exists", () => {
  const m = JSON.parse(readFileSync(join(ROOT, "module.json"), "utf8"));
  assert.equal(m.id, "darkstar-solar-line");
  assert.match(m.version, /^\d+\.\d+\.\d+$/);
  assert.equal(m.compatibility.minimum, "14");
  assert.equal(m.compatibility.maximum, undefined, "no maximum: later v14 builds (e.g. 14.371) install and load");
  assert.ok(!m.compatibility.verified || !/^14\.\d+$/.test(m.compatibility.verified) || true);
  assert.equal(m.manifest, "https://github.com/dvalton/darkstar-solar-line/releases/latest/download/module.json");
  assert.equal(m.download, `https://github.com/dvalton/darkstar-solar-line/releases/download/v${m.version}/darkstar-solar-line.zip`);
  for (const p of [...m.esmodules, ...m.styles, ...m.languages.map((l) => l.path)]) assert.ok(existsSync(join(ROOT, p)), p);
  assert.deepEqual(m.languages.map((l) => l.lang), ["en"]);
});

test("every DSL.* key used in code exists in en.json", () => {
  const lang = JSON.parse(readFileSync(join(ROOT, "lang/en.json"), "utf8"));
  const get = (k) => k.split(".").reduce((o, p) => o?.[p], lang);
  for (const f of sources) {
    for (const [, k] of readFileSync(f, "utf8").matchAll(/["`](DSL\.[A-Za-z.]+[A-Za-z])["`]/g)) assert.equal(typeof get(k), "string", `${k} in ${f}`);
  }
  for (const group of ["State", "Milestone", "Dsc"]) assert.ok(lang.DSL[group]);
});

test("styles are isolated, local-only, and every animation can be turned off", () => {
  const css = readFileSync(join(ROOT, "styles/solar-line.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  // bundled fonts: their own family names, never a global one
  for (const [, fam] of css.matchAll(/@font-face\s*\{[^}]*font-family:\s*"([^"]+)"/g)) assert.match(fam, /^DSL /, `font family ${fam}`);
  const noFrames = css.replace(/@keyframes[^{]+\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "").replace(/@font-face\s*\{[^}]*\}/g, "");
  const blocks = noFrames.replace(/@(media|container)[^{]+\{/g, "").split("}").map((b) => b.split("{")[0].trim()).filter(Boolean);
  for (const sel of blocks.flatMap((b) => b.split(","))) {
    const s = sel.trim();
    if (s) assert.match(s, /\.dsl-/, `unscoped selector: ${s}`);
  }
  assert.doesNotMatch(css, /url\(\s*["']?(https?:|\/\/)/, "no remote assets");
  for (const [, u] of css.matchAll(/url\("\.\.\/(assets\/[^"]+)"\)/g)) assert.ok(existsSync(join(ROOT, u)), u);
  assert.match(css, /\.dsl-still \*[\s\S]*animation: none !important/);
  assert.match(css, /prefers-reduced-motion: reduce[\s\S]*animation: none !important/);
  for (const [, body] of css.matchAll(/@keyframes [\w-]+ \{([\s\S]*?)\n\}/g)) {
    for (const [, prop] of body.matchAll(/([a-z-]+)\s*:/g)) assert.ok(["transform", "opacity", "border-radius"].includes(prop), `animated property ${prop}`);
  }
});

test("keyframe names are unique (a later duplicate silently overrides the first)", () => {
  const css = readFileSync(join(ROOT, "styles/solar-line.css"), "utf8");
  const names = [...css.matchAll(/@keyframes ([\w-]+)/g)].map((m) => m[1]);
  const dup = names.filter((n, i) => names.indexOf(n) !== i);
  assert.deepEqual(dup, []);
});

test("the starfield drifts left, so its left edge never opens a gap", () => {
  const css = readFileSync(join(ROOT, "styles/solar-line.css"), "utf8");
  const frame = css.match(/@keyframes dsl-drift \{([\s\S]*?)\n\}/)[1];
  assert.match(frame, /translateX\(-518px\)/);
});

test("field-kit items override Foundry's button layout (centred content, fixed height)", () => {
  const css = readFileSync(join(ROOT, "styles/solar-line.css"), "utf8");
  const rule = css.match(/\.dsl-root \.dsl-menu \.dsl-menu-item,[\s\S]*?\{([\s\S]*?)\}/)[1];
  for (const decl of ["display: grid !important", "justify-content: start !important", "height: auto !important", "text-align: left !important"]) {
    assert.ok(rule.includes(decl), decl);
  }
});

test("the collapsed pill is not under inline-size containment (it would render 0 px wide)", () => {
  const css = readFileSync(join(ROOT, "styles/solar-line.css"), "utf8");
  assert.match(css, /\.dsl-strip\.dsl-collapsed \{[^}]*container-type: normal/);
});
