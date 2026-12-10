/**
 * Player dashboards — pure HTML. They render published projections only.
 *   renderCrisisBoard: what the characters perceive of the Collective's state.
 *   renderFreemanBoard: the Free the Freeman tracker (locked: blurred decoy + teaser).
 * Animations use transform/opacity only; every visual is decorative (aria-hidden) and the
 * same facts are present as text for assistive technology.
 */
import { finite } from "./math.mjs";
import { esc } from "./render.mjs";
import { t } from "./i18n.mjs";

const TONES = ["good", "warn", "bad", "worst"];
const tone = (i, n) => TONES.at(Math.min(3, Math.round((i / Math.max(1, n - 1)) * 3))) ?? "good";
const fmt = (v) => (Number.isInteger(v) ? String(v) : v.toFixed(1));
const frac = (m, v = m.value) => Math.max(0, Math.min(1, (v - m.min) / (m.max - m.min || 1)));
/** 1 = healthy, 0 = worst, whichever direction the metric runs. */
const health = (m) => (finite(m.health) ? m.health : m.better === "low" ? 1 - frac(m) : frac(m));
const r1 = (x) => Math.round(x * 10) / 10;

/* ------------------------------------------------------------------ shared bits */

function sparkline(values, m) {
  const pts = values.filter(finite);
  if (pts.length < 2) return `<div class="dsl-spark dsl-spark--flat" aria-hidden="true"><span></span></div>`;
  const w = 160;
  const h = 34;
  const xy = pts.map((v, i) => [r1((i / (pts.length - 1)) * w), r1(h - 3 - frac(m, v) * (h - 6))]);
  const line = xy.map((p) => p.join(",")).join(" ");
  const [lx, ly] = xy.at(-1);
  return `<svg class="dsl-spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true" focusable="false">
<polygon class="dsl-spark-area" points="0,${h} ${line} ${w},${h}"/>
<polyline class="dsl-spark-line" points="${line}" vector-effect="non-scaling-stroke"/>
<circle class="dsl-spark-dot" cx="${lx}" cy="${ly}" r="2.6"/></svg>`;
}

function trendChip(m, hist) {
  const prev = hist.length > 1 ? hist.at(-2) : null;
  if (!finite(prev) || prev === m.value) return `<span class="dsl-trend dsl-trend--flat">${esc(t("DSL.Board.Steady"))}</span>`;
  const up = m.value > prev;
  const worse = m.better === "low" ? up : !up;
  return `<span class="dsl-trend dsl-trend--${worse ? "worse" : "better"}">${up ? "▲" : "▼"} ${esc(fmt(Math.abs(m.value - prev)))}</span>`;
}

/** The Contact Index's padlock, for redacted effects. */
const LOCK = `<svg class="dsl-lock" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="5.5" y="10.5" width="13" height="9.5" rx="1.5"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/></svg>`;

/** Redaction bars: fixed widths, independent of the hidden text. */
const redacted = (n = 3) =>
  `<span class="dsl-redact" aria-hidden="true">${[78, 92, 54, 70].slice(0, n).map((w) => `<i style="--w:${w}%"></i>`).join("")}</span>`;

/* ------------------------------------------------------------------ metric visuals */

/** Semicircle gauge: coloured arc from healthy to failing, needle swings in. */
function gauge(m) {
  const N = 18;
  const seg = [];
  for (let i = 0; i < N; i++) {
    const a0 = Math.PI * (1 - i / N);
    const a1 = Math.PI * (1 - (i + 1) / N) + 0.02;
    const p = (a, r) => `${r1(60 + r * Math.cos(a))},${r1(58 - r * Math.sin(a))}`;
    // position along the arc → health at that value
    const h = m.better === "low" ? 1 - (i + 0.5) / N : (i + 0.5) / N;
    const cls = h > 0.66 ? "good" : h > 0.4 ? "warn" : h > 0.2 ? "bad" : "worst";
    seg.push(`<path class="dsl-arc dsl-arc--${cls}" d="M${p(a0, 50)} A50 50 0 0 1 ${p(a1, 50)} L${p(a1, 40)} A40 40 0 0 0 ${p(a0, 40)}Z"/>`);
  }
  const deg = r1(frac(m) * 180);
  return `<svg class="dsl-gauge" viewBox="0 0 120 66" aria-hidden="true" focusable="false">${seg.join("")}
<g class="dsl-needle" style="--a:${deg}deg"><path d="M14,58 L60,55.6 L60,60.4Z"/></g><circle class="dsl-hub" cx="60" cy="58" r="4.5"/></svg>`;
}

/** Countdown digits for metrics measured in days. */
function countdown(m) {
  const digits = String(Math.round(m.value)).padStart(2, "0").split("");
  return `<div class="dsl-count" aria-hidden="true">${digits.map((d, i) => `<span class="dsl-digit" style="--i:${i}">${d}</span>`).join("")}<span class="dsl-count-unit">${esc(m.unit)}</span></div>
<div class="dsl-runway" aria-hidden="true"><span style="--v:${frac(m).toFixed(3)}"></span></div>`;
}

/** Pip matrix for counts (names, reviews…): lit pips share of the scale. */
function pips(m) {
  const N = 30;
  const lit = Math.round(frac(m) * N) || (m.value > m.min ? 1 : 0);
  return `<div class="dsl-pips" aria-hidden="true">${Array.from({ length: N }, (_, i) => `<i class="${i < lit ? "on" : ""}" style="--i:${i}"></i>`).join("")}</div>`;
}

function metricCard(m, history) {
  const hist = history?.[m.id] ?? [m.value];
  const kind = m.unit === "%" ? "gauge" : m.unit === "days" ? "count" : "pips";
  const tn = tone(m.bandIndex, m.bandCount);
  const value =
    kind === "gauge"
      ? `<div class="dsl-gauge-wrap">${gauge(m)}<strong class="dsl-gauge-value">${esc(fmt(m.value))}<small>%</small></strong></div>`
      : kind === "count"
        ? countdown(m)
        : `<div class="dsl-big"><strong>${esc(fmt(m.value))}</strong> <small>${esc(m.unit)}</small></div>${pips(m)}`;
  return `<article class="dsl-metric dsl-metric--${kind} dsl-tone--${tn}" aria-label="${esc(`${m.name}: ${fmt(m.value)}${m.unit === "%" ? "%" : ` ${m.unit}`} — ${m.band}`)}">
<header><span class="dsl-metric-name">${esc(m.name)}</span><span class="dsl-band"><i class="dsl-led" aria-hidden="true"></i>${esc(m.band)}</span></header>
${value}
<footer>${sparkline(hist, m)}${trendChip(m, hist)}</footer>
${m.description ? `<p class="dsl-metric-desc">${esc(m.description)}</p>` : ""}
</article>`;
}

/* ------------------------------------------------------------------ crisis */

function integrityRing(score, tn, bp) {
  const N = 50;
  const lit = Math.round(score * N);
  const danger = Math.round((bp / 100) * N);
  const ticks = Array.from(
    { length: N },
    (_, i) => `<i class="${i < lit ? "on" : ""}${i < danger ? " dz" : ""}" style="--r:${r1((i / N) * 360)}deg;--i:${i}"></i>`
  ).join("");
  return `<div class="dsl-ring dsl-tone--${tn}" aria-hidden="true">${ticks}
<span class="dsl-ring-bp" style="--r:${r1((bp / 100) * 360)}deg"><b></b></span>
<div class="dsl-ring-core"><strong>${Math.round(score * 100)}</strong><small>%</small></div><span class="dsl-ring-sweep"></span></div>`;
}

function consequenceTile(c) {
  const active = c.level > 0;
  const tn = active ? tone(c.level, c.maxLevel + 1) : "idle";
  const pipsHTML = Array.from({ length: c.maxLevel }, (_, i) => `<i class="${i < c.level ? "on" : ""}"></i>`).join("");
  let body;
  const effects = `<span class="dsl-effects-label">${esc(t("DSL.Board.Effects"))}</span>`;
  if (!c.revealed) body = `${effects}<div class="dsl-classified">${redacted(2)}<span class="dsl-stamp">${LOCK}${esc(t("DSL.Board.Unknown"))}</span></div>`;
  else {
    body = `${effects}<ol class="dsl-levels">${(c.levels ?? [])
      .map((l, i) => `<li class="${i + 1 === c.level ? "dsl-current" : i + 1 < c.level ? "dsl-past" : ""}"><span class="dsl-level-name">${esc(l.name)}</span> ${esc(l.text)}</li>`)
      .join("")}</ol>`;
  }
  return `<li class="dsl-threat dsl-tone--${tn}${active ? " dsl-active" : ""}">
<div class="dsl-threat-head"><span class="dsl-threat-sys">${esc(c.system)}</span><span class="dsl-threat-pips" aria-hidden="true">${pipsHTML}</span></div>
<div class="dsl-threat-name">${esc(c.name)}</div>
<div class="dsl-state">${esc(c.state)}</div>
${c.description ? `<p class="dsl-threat-desc">${esc(c.description)}</p>` : ""}
${body}</li>`;
}

function ticker(reports) {
  if (!reports.length) return "";
  const items = reports.map((r) => `<span class="dsl-tick-item">${esc(r.text)}</span>`).join("");
  return `<section class="dsl-ticker" aria-label="${esc(t("DSL.Board.FieldReports"))}"><span class="dsl-ticker-tag">${esc(t("DSL.Board.FieldReports"))}</span>
<div class="dsl-ticker-view"><div class="dsl-ticker-track" style="--n:${reports.length}"><div>${items}</div><div aria-hidden="true">${items}</div></div></div></section>`;
}

/**
 * @param {{crisis:object|null, reports?:Array, tab?:"dashboard"|"consequences"}} o
 */
export function renderCrisisBoard({ crisis = null, reports = [], tab = "dashboard" } = {}) {
  if (!crisis) {
    return `<div class="dsl-board dsl-board--crisis"><div class="dsl-nofeed"><span class="dsl-nofeed-radar" aria-hidden="true"></span><p>${esc(t("DSL.Board.NoFeed"))}</p></div>${ticker(reports)}</div>`;
  }
  const ms = crisis.metrics;
  const score = finite(crisis.integrity) ? crisis.integrity / 100 : ms.length ? ms.reduce((a, m) => a + health(m), 0) / ms.length : 1;
  const bp = finite(crisis.breakingPoint) ? crisis.breakingPoint : 35;
  const broken = score * 100 <= bp;
  // Headline status follows integrity (not the single worst metric).
  const pct = score * 100;
  const allNormal = ms.every((m) => m.bandIndex === 0);
  const level = broken ? "Broken" : allNormal ? "AllNormal" : pct >= 75 ? "Holding" : pct >= 55 ? "Strained" : "Critical";
  const wt = { Broken: "worst", AllNormal: "good", Holding: "warn", Strained: "bad", Critical: "worst" }[level];
  const active = crisis.consequences.filter((c) => c.level > 0);
  const status = t(`DSL.Board.${level}`);
  const margin = Math.round((score * 100 - bp) * 10) / 10;
  const ordered = [...crisis.consequences].sort((a, b) => b.level / (b.maxLevel || 1) - a.level / (a.maxLevel || 1));
  const current = tab === "consequences" ? "consequences" : "dashboard";
  const tabBtn = (id, label) => `<button type="button" role="tab" class="dsl-board-tab" data-tab="${id}" aria-selected="${current === id}">${label}</button>`;
  const nav = `<nav class="dsl-board-tabs dsl-seg" role="tablist">
${tabBtn("dashboard", esc(t("DSL.Board.TabDashboard")))}
${tabBtn("consequences", `${esc(t("DSL.Board.TabConsequences"))} <span class="dsl-tab-count dsl-tone--${active.length ? wt : "idle"}">${active.length}</span>`)}
</nav>`;
  const hero = `<header class="dsl-hero dsl-tone--${wt}${broken ? " dsl-broken" : ""}">
${integrityRing(score, wt, bp)}
<div class="dsl-hero-text">
<span class="dsl-eyebrow">${esc(t("DSL.Board.Integrity"))}</span>
<h2 class="dsl-status"><i class="dsl-led" aria-hidden="true"></i>${esc(status)}</h2>
<p class="dsl-hero-sub">${esc(t("DSL.Board.ActiveCount", { active: active.length, total: crisis.consequences.length }))}
<span class="dsl-bp-chip">${esc(broken ? t("DSL.Board.BreakingReached", { bp }) : t("DSL.Board.BreakingPoint", { bp, margin }))}</span></p>
<div class="dsl-hero-bars" aria-hidden="true">${ms.map((m) => `<span class="dsl-tone--${tone(m.bandIndex, m.bandCount)}" style="--v:${health(m).toFixed(3)}"><i></i></span>`).join("")}</div>
</div>
<span class="dsl-hero-scan" aria-hidden="true"></span>
</header>`;
  const body =
    current === "dashboard"
      ? `${hero}${ticker(reports)}<section class="dsl-metrics" aria-label="${esc(t("DSL.Board.Metrics"))}">${ms.map((m) => metricCard(m, crisis.history)).join("")}</section>`
      : `<section class="dsl-threats"><p class="dsl-threats-intro">${esc(t("DSL.Board.ConsequencesIntro"))}</p><ul>${ordered.map(consequenceTile).join("")}</ul></section>`;
  return `<div class="dsl-board dsl-board--crisis">${nav}<div role="tabpanel">${body}</div></div>`;
}

/* ------------------------------------------------------------------ Free the Freeman */

function coreDiagram(keys) {
  const n = keys.length || 1;
  const nodes = keys
    .map((k, i) => `<span class="dsl-node${k.revealed ? " on" : ""}" style="--r:${r1((i / n) * 360 - 90)}deg;--i:${i}"><b>${k.revealed ? "◆" : "◇"}</b></span>`)
    .join("");
  return `<div class="dsl-core" aria-hidden="true">
<span class="dsl-orbit dsl-orbit--a"></span><span class="dsl-orbit dsl-orbit--b"></span><span class="dsl-orbit dsl-orbit--c"></span>
<span class="dsl-core-glow"></span><span class="dsl-core-orb"></span>${nodes}</div>`;
}

function meter(n, total) {
  return `<span class="dsl-seg" aria-hidden="true">${Array.from({ length: total }, (_, i) => `<i class="${i < n ? "on" : ""}" style="--i:${i}"></i>`).join("")}</span>`;
}

function freemanBody(f) {
  const found = (list) => list.filter((x) => x.revealed).length;
  const kN = found(f.keys);
  const cN = found(f.crumbs);
  const key = (k, i) =>
    k.revealed
      ? `<li class="dsl-key on" style="--i:${i}"><span class="dsl-key-glyph" aria-hidden="true">◆</span><div><span class="dsl-fm-name">${esc(k.name)}</span>${k.location ? `<span class="dsl-fm-loc">${esc(k.location)}</span>` : ""}<p>${esc(k.text)}</p></div></li>`
      : `<li class="dsl-key" style="--i:${i}"><span class="dsl-key-glyph" aria-hidden="true">◇</span><div><span class="dsl-fm-name dsl-unknown">${esc(t("DSL.Board.Unknown"))}</span>${redacted(2)}</div></li>`;
  const crumb = (b, i) =>
    b.revealed
      ? `<li class="dsl-crumb on" style="--i:${i}"><span class="dsl-crumb-node" aria-hidden="true"></span><div class="dsl-crumb-card"><span class="dsl-fm-name">${esc(b.name)}</span>${b.location ? `<span class="dsl-fm-loc">${esc(b.location)}</span>` : ""}<p>${esc(b.text)}</p></div></li>`
      : `<li class="dsl-crumb" style="--i:${i}"><span class="dsl-crumb-node" aria-hidden="true"></span><div class="dsl-crumb-card"><span class="dsl-fm-name dsl-unknown">${esc(t("DSL.Board.Unknown"))}</span>${redacted(1)}</div></li>`;
  return `<header class="dsl-fm-hero">
${coreDiagram(f.keys)}
<div class="dsl-fm-hero-text">
<span class="dsl-eyebrow">${esc(t("DSL.Board.Containment"))}</span>
<h2>${esc(t("DSL.Board.FreemanTitle"))}</h2>
<div class="dsl-fm-stat"><span>${esc(t("DSL.Board.Keys", { n: kN, total: f.keys.length }))}</span>${meter(kN, f.keys.length)}</div>
<div class="dsl-fm-stat"><span>${esc(t("DSL.Board.Crumbs", { n: cN, total: f.crumbs.length }))}</span>${meter(cN, f.crumbs.length)}</div>
</div></header>
<section class="dsl-fm-keys"><h3>${esc(t("DSL.Board.KeysHead"))}</h3><ul>${f.keys.map(key).join("")}</ul></section>
<section class="dsl-fm-trail"><h3>${esc(t("DSL.Board.CrumbsHead"))}</h3><ol>${f.crumbs.map(crumb).join("")}</ol></section>`;
}

/** Decoy shown blurred behind the locked state. Built locally, from nothing in the pack. */
function decoy() {
  const unknown = (id) => ({ id, revealed: false });
  return freemanBody({
    keys: Array.from({ length: 6 }, (_, i) => unknown(`d${i}`)),
    crumbs: Array.from({ length: 6 }, (_, i) => unknown(`c${i}`))
  });
}

export function renderFreemanBoard({ freeman = null } = {}) {
  if (!freeman || !freeman.unlocked) {
    const teaser = freeman?.teaser ?? t("DSL.Board.Teaser");
    return `<div class="dsl-board dsl-board--freeman dsl-fm-locked">
<div class="dsl-fm-decoy" aria-hidden="true" inert>${decoy()}</div>
<div class="dsl-fm-veil"><span class="dsl-veil-noise" aria-hidden="true"></span><div class="dsl-veil-box"><span class="dsl-veil-lock" aria-hidden="true"></span><p class="dsl-veil-text">${esc(teaser)}</p></div></div>
</div>`;
  }
  return `<div class="dsl-board dsl-board--freeman">${freemanBody(freeman)}</div>`;
}
