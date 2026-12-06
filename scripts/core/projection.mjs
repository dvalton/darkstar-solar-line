/**
 * Private schedule validation, minimal public projection per state, and the GM's private view.
 *
 * Secrecy rule: the public projection is built from an allow-list, field by field. The private
 * schedule is never copied whole and then "hidden".
 */
import { STATES, isState, finite } from "./math.mjs";
import { t } from "./i18n.mjs";
import { validatePack, normalizeCrisisState, normalizeFreemanState, emptyCrisisState, emptyFreemanState } from "./crisis.mjs";

export const PUBLIC_VERSION = 1;
export const FIELDS = Object.freeze(["origin", "windowStart", "windowEnd", "impact", "ejection", "ejectionDuration"]);
export const fieldLabel = (f) => t(`DSL.Field.${f}`);

export function emptyPrivate() {
  return {
    version: 1,
    origin: null,
    originDisclosable: false,
    windowStart: null,
    windowEnd: null,
    impact: null,
    ejectionMode: "instant", // "instant" | "duration"
    ejection: null,
    ejectionDuration: null, // positive world seconds
    showMilestones: true,
    canonAnchor: null, // non-Gregorian calendars only: world instant that stands for the launch
    dsc: emptyDsc(),
    pack: null, // private content pack (Crisis + Free the Freeman), imported by the GM
    crisis: emptyCrisisState(),
    freeman: emptyFreemanState(),
    canary: null
  };
}

export const DSC_DIMENSIONS = Object.freeze(["coordination", "capacity", "legitimacy"]);
export const DSC_STATES = Object.freeze(["unknown", "stable", "strained", "degraded", "broken"]);

export function emptyDsc() {
  return Object.fromEntries(DSC_DIMENSIONS.map((k) => [k, { state: "unknown", note: "" }]));
}

/** Normalises a possibly partial or corrupt object read from storage. */
export function normalizePrivate(p) {
  const base = emptyPrivate();
  if (!p || typeof p !== "object") return base;
  const num = (v) => (finite(v) ? v : null);
  const out = {
    ...base,
    origin: num(p.origin),
    originDisclosable: p.originDisclosable === true,
    windowStart: num(p.windowStart),
    windowEnd: num(p.windowEnd),
    impact: num(p.impact),
    ejectionMode: p.ejectionMode === "duration" ? "duration" : "instant",
    ejection: num(p.ejection),
    ejectionDuration: num(p.ejectionDuration),
    showMilestones: p.showMilestones !== false,
    canonAnchor: num(p.canonAnchor),
    canary: typeof p.canary === "string" ? p.canary : null,
    dsc: emptyDsc(),
    pack: p.pack ? validatePack(p.pack).pack : null,
    crisis: normalizeCrisisState(p.crisis),
    freeman: normalizeFreemanState(p.freeman)
  };
  if (p.dsc && typeof p.dsc === "object") {
    for (const k of DSC_DIMENSIONS) {
      const d = p.dsc[k];
      if (d && typeof d === "object") {
        out.dsc[k] = {
          state: DSC_STATES.includes(d.state) ? d.state : "unknown",
          note: typeof d.note === "string" ? d.note.slice(0, 280) : ""
        };
      }
    }
  }
  return out;
}

/**
 * Effective schedule: in canon mode the date fields are replaced by the canon instants (already
 * converted to world time by the Foundry layer). Manual values stay stored, untouched, for when
 * canon mode is turned off.
 */
export function applyCanon(p, canon) {
  if (!canon?.ok) return p;
  return {
    ...p,
    origin: canon.origin,
    windowStart: canon.windowStart,
    windowEnd: canon.windowEnd,
    impact: canon.impact,
    ejectionMode: "instant",
    ejection: canon.ejection
  };
}

/** Resolved ejection instant (explicit instant, or impact + duration). */
export function resolveEjection(p) {
  if (p.ejectionMode === "duration") {
    if (!finite(p.impact) || !finite(p.ejectionDuration) || !(p.ejectionDuration > 0)) return null;
    return p.impact + p.ejectionDuration;
  }
  return finite(p.ejection) ? p.ejection : null;
}

const err = (field, key) => ({ field, label: fieldLabel(field), message: t(`DSL.Error.${key}`) });

/**
 * Checks the fields a state needs. Partial forms are fine: only what the state uses is required.
 */
export function validateForState(state, priv, { now = null, publish = false } = {}) {
  const p = normalizePrivate(priv);
  const errors = [];
  if (!isState(state)) return [err("state", "UnknownState")];

  if (state === "forecast") {
    if (!finite(p.windowStart)) errors.push(err("windowStart", "RequiredForecast"));
    if (!finite(p.windowEnd)) errors.push(err("windowEnd", "RequiredForecast"));
    if (finite(p.windowStart) && finite(p.windowEnd) && !(p.windowEnd > p.windowStart)) errors.push(err("windowEnd", "WindowOrder"));
    if (p.originDisclosable && finite(p.origin) && finite(p.windowStart) && !(p.origin < p.windowStart)) {
      errors.push(err("origin", "OriginBeforeWindow"));
    }
  }
  if (state === "exact") {
    if (!finite(p.impact)) errors.push(err("impact", "RequiredExact"));
    if (finite(p.origin) && finite(p.impact) && !(p.origin < p.impact)) errors.push(err("origin", "OriginBeforeImpact"));
  }
  if (state === "impact") {
    if (!finite(p.impact)) errors.push(err("impact", "RequiredImpact"));
    if (p.ejectionMode === "duration") {
      if (!finite(p.ejectionDuration)) errors.push(err("ejectionDuration", "DurationMissing"));
      else if (!(p.ejectionDuration > 0)) errors.push(err("ejectionDuration", "DurationPositive"));
    } else if (!finite(p.ejection)) errors.push(err("ejection", "RequiredImpact"));
    else if (finite(p.impact) && !(p.ejection > p.impact)) errors.push(err("ejection", "EjectionOrder"));
    if (publish && finite(p.impact) && finite(now) && now < p.impact) errors.push(err("impact", "ImpactNotReached"));
  }
  return errors;
}

/** Fields allowed in each public projection (also used by the secrecy tests). */
export const PUBLIC_FIELDS = Object.freeze({
  none: [],
  forecast: ["start", "end", "origin"],
  exact: ["impact", "origin"],
  impact: ["impact", "ejection"]
});

/**
 * Minimal public projection. Only the fields listed here leave the GM.
 * @returns {{ok:boolean, errors:Array, projection:object|null}}
 */
export function buildProjection(state, priv, { now, previous = null } = {}) {
  const p = normalizePrivate(priv);
  const errors = validateForState(state, p, { now, publish: true });
  if (errors.length) return { ok: false, errors, projection: null };

  let data;
  if (state === "none") data = {};
  else if (state === "forecast") {
    data = { start: p.windowStart, end: p.windowEnd };
    if (p.originDisclosable && finite(p.origin)) data.origin = p.origin;
  } else if (state === "exact") {
    data = { impact: p.impact };
    if (p.originDisclosable && finite(p.origin)) data.origin = p.origin;
  } else data = { impact: p.impact, ejection: resolveEjection(p) };

  const prev = isValidProjection(previous) ? previous : null;
  const projection = { v: PUBLIC_VERSION, state, rev: (prev?.rev ?? 0) + 1, publishedAt: finite(now) ? now : null, data };
  if (state === "forecast") {
    const a = prev?.state === "forecast" ? prev.data : null;
    projection.revised = !!a && (a.start !== data.start || a.end !== data.end || (a.origin ?? null) !== (data.origin ?? null));
  }
  if (state === "exact") projection.milestones = p.showMilestones;
  return { ok: true, errors: [], projection };
}

/** Validates a projection read from shared storage. */
export function isValidProjection(x) {
  if (!x || typeof x !== "object" || x.v !== PUBLIC_VERSION || !isState(x.state)) return false;
  if (!x.data || typeof x.data !== "object") return false;
  const allowed = PUBLIC_FIELDS[x.state];
  for (const [k, v] of Object.entries(x.data)) if (!allowed.includes(k) || !finite(v)) return false;
  return true;
}

/**
 * GM's private view: full private schedule, in the GM's chosen mode. Never written to shared storage.
 */
export function buildPrivateView(mode, priv, { now } = {}) {
  const p = normalizePrivate(priv);
  const state = isState(mode) ? mode : "none";
  const pending = validateForState(state, p, { now, publish: false });
  const data = {};
  if (state === "forecast") {
    if (finite(p.windowStart)) data.start = p.windowStart;
    if (finite(p.windowEnd)) data.end = p.windowEnd;
    if (finite(p.origin)) data.origin = p.origin;
  } else if (state === "exact") {
    if (finite(p.impact)) data.impact = p.impact;
    if (finite(p.origin)) data.origin = p.origin;
  } else if (state === "impact") {
    if (finite(p.impact)) data.impact = p.impact;
    const ej = resolveEjection(p);
    if (finite(ej)) data.ejection = ej;
  }
  return { private: true, state, data, pending, milestones: state === "exact" };
}

export { STATES };
