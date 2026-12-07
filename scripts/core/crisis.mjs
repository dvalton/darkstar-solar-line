/**
 * Crisis & Free the Freeman — pure engine.
 *
 * Campaign content (metrics, consequences, breadcrumbs, keys) is NOT shipped in this module: the
 * repository is public and the module's code runs on every player's machine. The GM imports a private
 * content pack; only the minimal published projections below ever leave the GM.
 */
import { finite } from "./math.mjs";

export const PACK_FORMAT = "darkstar-solar-line/content-pack";
export const LEVEL_NAMES = Object.freeze(["Not occurring", "In effect", "Escalated", "Severe"]);
const OPS = { "<": (a, b) => a < b, "<=": (a, b) => a <= b, ">": (a, b) => a > b, ">=": (a, b) => a >= b };
const str = (v, max = 2000) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const slug = (v) => typeof v === "string" && /^[a-z0-9][a-z0-9-]{0,63}$/.test(v);

/* ------------------------------------------------------------------ pack */
/**
 * Validates and normalises a content pack. Unknown fields are dropped.
 * @returns {{ok:boolean, errors:string[], pack:object|null}}
 */
export function validatePack(raw) {
  const errors = [];
  const fail = (m) => errors.push(m);
  if (!raw || typeof raw !== "object") return { ok: false, errors: ["Not a JSON object."], pack: null };
  if (raw.format !== PACK_FORMAT) fail(`"format" must be "${PACK_FORMAT}".`);
  const metrics = [];
  const ids = new Set();
  for (const [i, m] of (Array.isArray(raw.crisis?.metrics) ? raw.crisis.metrics : []).entries()) {
    const where = `crisis.metrics[${i}]`;
    if (!slug(m?.id) || ids.has(m.id)) {
      fail(`${where}.id missing, invalid or duplicated.`);
      continue;
    }
    ids.add(m.id);
    const bands = (Array.isArray(m.bands) ? m.bands : []).map((b) => ({
      name: str(b?.name, 40),
      ...(finite(b?.min) ? { min: b.min } : {}),
      ...(finite(b?.max) ? { max: b.max } : {})
    }));
    if (bands.length < 2 || bands.some((b) => !b.name)) fail(`${where}.bands needs at least two named bands.`);
    const min = finite(m.min) ? m.min : 0;
    const max = finite(m.max) ? m.max : 100;
    if (!(max > min)) fail(`${where}: max must be greater than min.`);
    metrics.push({
      id: m.id,
      name: str(m.name, 80) || m.id,
      unit: str(m.unit, 20),
      min,
      max,
      step: finite(m.step) && m.step > 0 ? m.step : 1,
      better: m.better === "low" ? "low" : "high",
      description: str(m.description, 400),
      initial: finite(m.initial) ? m.initial : min,
      bands
    });
  }
  const consequences = [];
  const cids = new Set();
  for (const [i, c] of (Array.isArray(raw.crisis?.consequences) ? raw.crisis.consequences : []).entries()) {
    const where = `crisis.consequences[${i}]`;
    if (!slug(c?.id) || cids.has(c.id)) {
      fail(`${where}.id missing, invalid or duplicated.`);
      continue;
    }
    cids.add(c.id);
    if (!ids.has(c.metric)) fail(`${where}.metric "${c.metric}" is not a metric id.`);
    const levels = (Array.isArray(c.levels) ? c.levels : []).map((l, j) => {
      if (!OPS[l?.when?.op] || !finite(l?.when?.value)) fail(`${where}.levels[${j}].when needs op (<, <=, >, >=) and value.`);
      return { name: str(l?.name, 40) || LEVEL_NAMES.at(j + 1) || `Level ${j + 1}`, when: { op: l?.when?.op, value: l?.when?.value }, text: str(l?.text, 1200) };
    });
    if (!levels.length || levels.length > 3) fail(`${where}.levels needs 1 to 3 levels.`);
    consequences.push({ id: c.id, name: str(c.name, 80) || c.id, system: str(c.system, 40) || "General", description: str(c.description, 600), metric: c.metric, levels, gm: str(c.gm, 1200) });
  }
  if (!metrics.length) fail("crisis.metrics is empty.");
  const items = (list, kind) => {
    const out = [];
    const seen = new Set();
    for (const [i, x] of (Array.isArray(list) ? list : []).entries()) {
      if (!slug(x?.id) || seen.has(x.id)) {
        fail(`freeman.${kind}[${i}].id missing, invalid or duplicated.`);
        continue;
      }
      seen.add(x.id);
      out.push({ id: x.id, name: str(x.name, 80) || x.id, location: str(x.location, 120), text: str(x.text, 1200), gm: str(x.gm, 1200) });
    }
    return out;
  };
  const freeman = {
    teaser: str(raw.freeman?.teaser, 200) || "You have heard this before somewhere...",
    keys: items(raw.freeman?.keys, "keys"),
    crumbs: items(raw.freeman?.crumbs, "crumbs")
  };
  if (errors.length) return { ok: false, errors, pack: null };
  return { ok: true, errors: [], pack: { format: PACK_FORMAT, id: str(raw.id, 64) || "pack", title: str(raw.title, 120), version: finite(raw.version) ? raw.version : 1, crisis: { metrics, consequences, breakingPoint: breakingPointOf(raw.crisis?.breakingPoint) }, freeman } };
}

/* ------------------------------------------------------------------ evaluation */
export function clampMetric(m, v) {
  if (!finite(v)) return m.initial;
  return Math.min(m.max, Math.max(m.min, Math.round(v / m.step) * m.step));
}

/** First band whose bounds hold; a band with no bound is the fallback. */
export function bandOf(m, v) {
  for (const [i, b] of m.bands.entries()) {
    const okMin = b.min === undefined || v >= b.min;
    const okMax = b.max === undefined || v <= b.max;
    if (okMin && okMax && (b.min !== undefined || b.max !== undefined)) return { index: i, name: b.name };
  }
  const last = m.bands.length - 1;
  return { index: last, name: m.bands.at(last).name };
}

/** Highest level whose condition holds (levels are ordered by severity); 0 = Dormant. */
export function levelOf(c, v) {
  let level = 0;
  c.levels.forEach((l, i) => {
    if (finite(v) && OPS[l.when.op]?.(v, l.when.value)) level = i + 1;
  });
  return { level, state: level ? c.levels.at(level - 1).name : LEVEL_NAMES[0] };
}

export function emptyCrisisState() {
  return { values: {}, reveal: {} };
}
export function emptyFreemanState() {
  return { unlocked: false, reveal: {} };
}

export function normalizeCrisisState(s) {
  const out = emptyCrisisState();
  if (s && typeof s === "object") {
    for (const [k, v] of Object.entries(s.values ?? {})) if (slug(k) && finite(v)) out.values[k] = v;
    for (const [k, v] of Object.entries(s.reveal ?? {})) if (slug(k) && v === true) out.reveal[k] = true;
  }
  return out;
}
export function normalizeFreemanState(s) {
  const out = emptyFreemanState();
  if (s && typeof s === "object") {
    out.unlocked = s.unlocked === true;
    for (const [k, v] of Object.entries(s.reveal ?? {})) if (slug(k) && v === true) out.reveal[k] = true;
  }
  return out;
}

const valueOf = (pack, state, id) => {
  const m = pack.crisis.metrics.find((x) => x.id === id);
  return m ? clampMetric(m, state.values[id] ?? m.initial) : null;
};

/** GM's full view (private). */
export function crisisGmView(pack, state) {
  if (!pack) return null;
  const s = normalizeCrisisState(state);
  return {
    metrics: pack.crisis.metrics.map((m) => {
      const value = valueOf(pack, s, m.id);
      return { ...m, value, band: bandOf(m, value) };
    }),
    consequences: pack.crisis.consequences.map((c) => ({ ...c, ...levelOf(c, valueOf(pack, s, c.metric)), revealed: s.reveal[c.id] === true }))
  };
}

const HISTORY = 8;

/**
 * Minimal public projection of the crisis. Consequence mechanics are included ONLY when revealed;
 * thresholds, GM notes and unrevealed text never leave.
 */
export function buildCrisisProjection(pack, state, { now = null, previous = null } = {}) {
  const view = crisisGmView(pack, state);
  if (!view) return null;
  const prevHist = previous?.history ?? {};
  const history = {};
  const metrics = view.metrics.map((m) => {
    // History records changes only: re-syncing the same value (e.g. after a reveal) adds nothing.
    const h = Array.isArray(prevHist[m.id]) ? prevHist[m.id] : [];
    history[m.id] = (h.at(-1) === m.value ? h : [...h, m.value]).slice(-HISTORY);
    return { id: m.id, name: m.name, unit: m.unit, min: m.min, max: m.max, better: m.better, description: m.description, value: m.value, band: m.band.name, bandIndex: m.band.index, bandCount: m.bands.length, health: Math.round(healthOf(m, m.value) * 1000) / 1000 };
  });
  const consequences = view.consequences.map((c) => {
    // Title and explanation are always public; only the effects (level texts) wait for a reveal.
    const out = { id: c.id, name: c.name, system: c.system, description: c.description, level: c.level, state: c.state, maxLevel: c.levels.length, revealed: c.revealed };
    if (c.revealed) out.levels = c.levels.map((l) => ({ name: l.name, text: l.text }));
    return out;
  });
  return { v: 1, rev: (previous?.rev ?? 0) + 1, publishedAt: finite(now) ? now : null, metrics, consequences, history, integrity: integrityOf(metrics.map((m) => m.health)), breakingPoint: pack.crisis.breakingPoint };
}

/** Projection of Free the Freeman: nothing but the teaser while locked; only revealed items otherwise. */
export function buildFreemanProjection(pack, state, { now = null, previous = null } = {}) {
  if (!pack) return null;
  const s = normalizeFreemanState(state);
  const base = { v: 1, rev: (previous?.rev ?? 0) + 1, publishedAt: finite(now) ? now : null, unlocked: s.unlocked, teaser: pack.freeman.teaser };
  if (!s.unlocked) return base;
  const pub = (x) => (s.reveal[x.id] ? { id: x.id, revealed: true, name: x.name, location: x.location, text: x.text } : { id: x.id, revealed: false });
  return { ...base, keys: pack.freeman.keys.map(pub), crumbs: pack.freeman.crumbs.map(pub) };
}

export function isValidCrisisProjection(p) {
  return !!p && p.v === 1 && Array.isArray(p.metrics) && Array.isArray(p.consequences);
}
export function isValidFreemanProjection(p) {
  return !!p && p.v === 1 && typeof p.unlocked === "boolean";
}

/** Which metric values / reveals differ from what the party last received. */
export function crisisChanges(pack, state, published) {
  if (!pack) return [];
  const proj = buildCrisisProjection(pack, state, { previous: published });
  if (!published) return ["first publication"];
  const out = [];
  for (const m of proj.metrics) {
    const p = published.metrics?.find((x) => x.id === m.id);
    if (!p || p.value !== m.value) out.push(`${m.name}: ${p ? p.value : "—"} → ${m.value}`);
  }
  for (const c of proj.consequences) {
    const p = published.consequences?.find((x) => x.id === c.id);
    if (!p || p.level !== c.level) out.push(`${c.name}: ${p ? p.state : "—"} → ${c.state}`);
    if (!p || p.revealed !== c.revealed) out.push(`${c.name}: ${c.revealed ? "revealed" : "hidden"}`);
  }
  return out;
}

/**
 * Health of one metric, 0–1, measured against its own bands: each band boundary is an equally
 * spaced anchor, so "Strained" means the same distance from healthy on every scale.
 */
export function healthOf(m, v) {
  const n = m.bands.length;
  const low = m.better === "low";
  const anchors = [[low ? m.min : m.max, 1]];
  m.bands.slice(0, -1).forEach((b, i) => {
    const edge = low ? b.max : b.min;
    if (finite(edge)) anchors.push([edge, 1 - (i + 1) / n]);
  });
  anchors.push([low ? m.max : m.min, 0]);
  if (low) anchors.forEach((a) => (a[0] = -a[0]));
  const x = low ? -v : v;
  // anchors run from the healthy end downwards in x
  if (x >= anchors[0][0]) return 1;
  for (let i = 1; i < anchors.length; i++) {
    const [x0, h0] = anchors[i - 1];
    const [x1, h1] = anchors[i];
    if (x >= x1) return x0 === x1 ? h1 : h1 + ((x - x1) / (x0 - x1)) * (h0 - h1);
  }
  return 0;
}

/** Collective integrity, 0–100: mean health of the metrics. */
export function integrityOf(healths) {
  if (!healths.length) return 100;
  return Math.round((healths.reduce((a, b) => a + b, 0) / healths.length) * 1000) / 10;
}

/** Integrity below which the Collective can no longer exist as an institution. Default 35. */
export function breakingPointOf(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 && n < 100 ? n : 35;
}
