/**
 * DSC Board — pure HTML rendering of what the party has received (published projections only).
 * Tabs: Crisis (metrics, consequences, field reports) and Free the Freeman.
 */
import { finite } from "./math.mjs";
import { esc } from "./render.mjs";
import { t } from "./i18n.mjs";

const TONES = ["good", "warn", "bad", "worst"];
const tone = (i, n) => TONES.at(Math.min(TONES.length - 1, Math.round((i / Math.max(1, n - 1)) * (TONES.length - 1)))) ?? "good";
const fmt = (v, unit) => `${Number.isInteger(v) ? v : v.toFixed(1)}${unit === "%" ? "%" : ""}`;

function sparkline(values, m) {
  const pts = values.filter(finite);
  if (pts.length < 2) return "";
  const w = 120;
  const h = 26;
  const span = m.max - m.min || 1;
  const xy = pts.map((v, i) => `${((i / (pts.length - 1)) * w).toFixed(1)},${(h - 2 - ((v - m.min) / span) * (h - 4)).toFixed(1)}`);
  return `<svg class="dsl-spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true" focusable="false"><polyline points="${xy.join(" ")}" fill="none" stroke="currentColor" stroke-width="1.5" vector-effect="non-scaling-stroke"/></svg>`;
}

function metricCard(m, history) {
  const hist = history?.[m.id] ?? [m.value];
  const prev = hist.length > 1 ? hist.at(-2) : null;
  let trend = "";
  if (finite(prev) && prev !== m.value) {
    const up = m.value > prev;
    const worse = m.better === "low" ? up : !up;
    trend = `<span class="dsl-trend dsl-trend--${worse ? "worse" : "better"}">${up ? "▲" : "▼"} ${esc(fmt(Math.abs(m.value - prev), m.unit))}</span>`;
  }
  const fill = Math.max(0, Math.min(1, (m.value - m.min) / (m.max - m.min || 1)));
  const tn = tone(m.bandIndex, m.bandCount);
  return `<article class="dsl-metric dsl-tone--${tn}">
<header><span class="dsl-metric-name">${esc(m.name)}</span><span class="dsl-band">${esc(m.band)}</span></header>
<div class="dsl-metric-value"><strong>${esc(fmt(m.value, m.unit))}</strong>${m.unit && m.unit !== "%" ? ` <span class="dsl-unit">${esc(m.unit)}</span>` : ""}${trend}</div>
<div class="dsl-meter" aria-hidden="true"><span style="--v:${fill.toFixed(3)}"></span></div>
${sparkline(hist, m)}
${m.description ? `<p class="dsl-metric-desc">${esc(m.description)}</p>` : ""}
</article>`;
}

function consequenceRow(c) {
  const tn = c.level === 0 ? "idle" : tone(c.level, c.maxLevel + 1);
  let body;
  if (!c.revealed) body = `<p class="dsl-unknown">${esc(t("DSL.Board.Unknown"))}</p>`;
  else {
    body = `<ol class="dsl-levels">${(c.levels ?? [])
      .map((l, i) => `<li class="${i + 1 === c.level ? "dsl-current" : ""}"><span class="dsl-level-name">${esc(l.name)}</span> ${esc(l.text)}</li>`)
      .join("")}</ol>`;
  }
  return `<li class="dsl-consequence dsl-tone--${tn}"><div class="dsl-cq-head"><span class="dsl-cq-name">${esc(c.name)}</span><span class="dsl-state">${esc(c.state)}</span></div>${body}</li>`;
}

export function renderCrisis(crisis, reports = []) {
  const rep = reports.length
    ? `<section class="dsl-reports"><h3>${esc(t("DSL.Board.FieldReports"))}</h3><ul>${reports.map((r) => `<li>${esc(r.text)}</li>`).join("")}</ul></section>`
    : "";
  if (!crisis) return `${rep}<p class="dsl-empty">${esc(t("DSL.Board.NothingYet"))}</p>`;
  const groups = new Map();
  for (const c of crisis.consequences) groups.set(c.system, [...(groups.get(c.system) ?? []), c]);
  const active = crisis.consequences.filter((c) => c.level > 0).length;
  return `${rep}
<section class="dsl-metrics" aria-label="${esc(t("DSL.Board.Metrics"))}">${crisis.metrics.map((m) => metricCard(m, crisis.history)).join("")}</section>
<section class="dsl-consequences"><h3>${esc(t("DSL.Board.Consequences", { active, total: crisis.consequences.length }))}</h3>
${[...groups.entries()].map(([sys, list]) => `<h4>${esc(sys)}</h4><ul>${list.map(consequenceRow).join("")}</ul>`).join("")}
</section>`;
}

export function renderFreeman(freeman) {
  if (!freeman || !freeman.unlocked) {
    return `<div class="dsl-locked"><p>${esc(freeman?.teaser ?? "You have heard this before somewhere...")}</p></div>`;
  }
  const card = (x, kind) =>
    x.revealed
      ? `<li class="dsl-fm dsl-fm--${kind}"><span class="dsl-fm-name">${esc(x.name)}</span>${x.location ? `<span class="dsl-fm-loc">${esc(x.location)}</span>` : ""}<p>${esc(x.text)}</p></li>`
      : `<li class="dsl-fm dsl-fm--${kind} dsl-fm--unknown"><span class="dsl-fm-name">${esc(t("DSL.Board.Unknown"))}</span></li>`;
  const found = (list) => list.filter((x) => x.revealed).length;
  return `<section class="dsl-fm-keys"><h3>${esc(t("DSL.Board.Keys", { n: found(freeman.keys), total: freeman.keys.length }))}</h3><ul>${freeman.keys.map((k) => card(k, "key")).join("")}</ul></section>
<section class="dsl-fm-crumbs"><h3>${esc(t("DSL.Board.Crumbs", { n: found(freeman.crumbs), total: freeman.crumbs.length }))}</h3><ul>${freeman.crumbs.map((b) => card(b, "crumb")).join("")}</ul></section>`;
}

/**
 * @param {{crisis:object|null, freeman:object|null, reports:Array, tab:"crisis"|"freeman", date?:(t:number)=>string}} o
 */
export function renderBoard(o) {
  const tab = o.tab === "freeman" ? "freeman" : "crisis";
  const stamp = tab === "crisis" ? o.crisis?.publishedAt : o.freeman?.publishedAt;
  const when = finite(stamp) && o.date ? `<span class="dsl-board-stamp">${esc(t("DSL.Board.Updated", { date: o.date(stamp) }))}</span>` : "";
  return `<div class="dsl-board">
<nav class="dsl-board-tabs" role="tablist">
<button type="button" role="tab" class="dsl-board-tab" data-tab="crisis" aria-selected="${tab === "crisis"}">${esc(t("DSL.Board.Crisis"))}</button>
<button type="button" role="tab" class="dsl-board-tab" data-tab="freeman" aria-selected="${tab === "freeman"}">${esc(t("DSL.Board.Freeman"))}</button>
${when}
</nav>
<div class="dsl-board-body" role="tabpanel">${tab === "crisis" ? renderCrisis(o.crisis, o.reports ?? []) : renderFreeman(o.freeman)}</div>
</div>`;
}
