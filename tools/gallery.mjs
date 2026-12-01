// Static page with every composition, for visual review. Usage: node tools/gallery.mjs out.html
import { writeFileSync, readFileSync } from "node:fs";
import { setTranslator, makeTranslator } from "../scripts/core/i18n.mjs";
import { buildModel } from "../scripts/core/model.mjs";
import { renderStrip } from "../scripts/core/render.mjs";
setTranslator(makeTranslator(JSON.parse(readFileSync(new URL("../lang/en.json", import.meta.url), "utf8"))));
const D = 86400;
const fmt = { scale: { secDay: D, secHour: 3600, secMinute: 60 }, date: (t) => `${Math.floor(t / D) % 30 + 1} Month ${Math.floor(t / D / 30) % 12 + 1}, ${String(Math.floor((t % D) / 3600)).padStart(2, "0")}:00` };
const P = (state, data, extra = {}) => ({ v: 1, state, rev: 1, publishedAt: 100 * D, data, ...extra });
const cases = [
  ["No forecast", P("none", {}), 108 * D, {}],
  ["Forecast · no reference", P("forecast", { start: 126 * D, end: 132 * D }, { revised: false }), 108 * D, {}],
  ["Forecast · reference, revised (detail open)", P("forecast", { start: 126 * D, end: 132 * D, origin: 60 * D }, { revised: true, rev: 2 }), 108 * D, { open: true }],
  ["Exact date · canon milestones, 20 h before impact", P("exact", { impact: 130 * D }, { milestones: true }), 130 * D - 20 * 3600, {}],
  ["Exact date · canon milestones, 25 min before impact", P("exact", { impact: 130 * D }, { milestones: true }), 130 * D - 25 * 60, { open: true }],
  ["Exact date · canon milestones, 12 days before", P("exact", { impact: 130 * D }, { milestones: true }), 118 * D, {}],
  ["Exact date · no reference", P("exact", { impact: 130 * D }), 118 * D, {}],
  ["Impact occurred · 62%", P("impact", { impact: 130 * D, ejection: 150 * D }), 137.6 * D, { dsc: { signals: [{ id: "a", text: "The dock crew awaits second authorisation" }] } }],
  ["Impact occurred · threshold", P("impact", { impact: 130 * D, ejection: 150 * D }), 150 * D, {}],
  ["GM · preview before impact", { private: true, state: "impact", data: { impact: 130 * D, ejection: 150 * D }, pending: [] }, 120 * D, { isGM: true, badges: ["GM view · party sees: Forecast"] }],
  ["Collapsed", P("exact", { impact: 130 * D }), 118 * D, { collapsed: true }]
];
let body = "";
cases.forEach(([name, v, now, o], i) => {
  const html = renderStrip(buildModel(v, now, fmt), { id: `g${i}`, ...o });
  body += `<h3>${name}</h3><div class="maps"><div class="map dark"><div class="dsl-root" style="position:static;transform:none">${html}</div></div><div class="map light"><div class="dsl-root" style="position:static;transform:none">${html}</div></div></div>`;
});
const css = new URL("../styles/solar-line.css", import.meta.url).href;
writeFileSync(process.argv[2], `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="${css}"><style>
body{font-family:Signika,sans-serif;background:#1b1b1b;color:#ddd;margin:16px} h3{margin:14px 0 4px;font-size:13px}
.maps{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px}.map{padding:14px;border-radius:4px}
.dark{background:repeating-linear-gradient(45deg,#0c1012,#0c1012 14px,#151b1f 14px,#151b1f 28px)}
.light{background:repeating-linear-gradient(45deg,#e9e2cf,#e9e2cf 14px,#d8cfb6 14px,#d8cfb6 28px)}</style><body>${body}</body>`);
