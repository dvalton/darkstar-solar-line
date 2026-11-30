/**
 * Pure calculations. Every function takes absolute world instants (seconds, the same base as
 * game.time.worldTime). Nothing reads a real-time clock and nothing accumulates deltas.
 */
import { t } from "./i18n.mjs";

export const STATES = Object.freeze(["none", "forecast", "exact", "impact"]);

export const isState = (s) => STATES.includes(s);
export const finite = (n) => typeof n === "number" && Number.isFinite(n);

export function clamp(v, min, max) {
  if (!finite(v)) return min;
  return Math.min(max, Math.max(min, v));
}

/** Removes floating point noise (17.999999999 → 18) before floor/ceil. */
const tidy = (x) => Math.round(x * 1e9) / 1e9;

/** progress = clamp((now − origin) / (impact − origin), 0, 1); null when not computable. */
export function approachProgress(now, origin, impact) {
  if (!finite(now) || !finite(origin) || !finite(impact)) return null;
  const span = impact - origin;
  if (!(span > 0)) return null;
  return clamp((now - origin) / span, 0, 1);
}

/** remaining = 100 × clamp((ejection − now) / (ejection − impact), 0, 1); null when not computable. */
export function remainingStructure(now, impact, ejection) {
  if (!finite(now) || !finite(impact) || !finite(ejection)) return null;
  const span = ejection - impact;
  if (!(span > 0)) return null;
  return 100 * clamp((ejection - now) / span, 0, 1);
}

/** Time left until target, never negative. */
export function timeLeft(now, target) {
  if (!finite(now) || !finite(target)) return null;
  return Math.max(0, target - now);
}

/**
 * Forecast window read from now. Lower bound floored, upper bound ceiled: uncertainty is never narrowed.
 * @returns {{phase:"before"|"inside"|"closed", min:number, max:number}|null}
 */
export function readWindow(now, start, end, unitSeconds) {
  if (!finite(now) || !finite(start) || !finite(end) || !(end > start)) return null;
  if (!finite(unitSeconds) || !(unitSeconds > 0)) return null;
  if (now > end) return { phase: "closed", min: 0, max: 0 };
  if (now >= start) return { phase: "inside", min: 0, max: Math.ceil(tidy((end - now) / unitSeconds)) };
  return {
    phase: "before",
    min: Math.max(0, Math.floor(tidy((start - now) / unitSeconds))),
    max: Math.max(0, Math.ceil(tidy((end - now) / unitSeconds)))
  };
}

/** Fraction 0..1 of an instant on the scale [a, b]; null when the scale is invalid. */
export function fraction(x, a, b) {
  if (!finite(x) || !finite(a) || !finite(b) || !(b > a)) return null;
  return clamp((x - a) / (b - a), 0, 1);
}

/** Display percentage: never 0 before the threshold, never 100 after the impact. */
export function formatPercent(pct) {
  if (!finite(pct)) return "—";
  if (pct >= 100) return "100";
  if (pct <= 0) return "0";
  if (pct < 1) return "<1";
  if (pct > 99) return "99";
  return String(Math.floor(tidy(pct)));
}

export function formatNumber(n, decimals = 0) {
  if (!finite(n)) return "—";
  const f = Math.pow(10, decimals);
  return (Math.floor(tidy(n * f)) / f).toFixed(decimals);
}

/**
 * Formats a non-negative duration with the active calendar's scale.
 * scale: { secDay: number|null, secHour: number, secMinute: number }
 * Without a trusted day length, uses explicit 3,600 s hours.
 */
export function formatDuration(sec, scale) {
  if (!finite(sec)) return "—";
  const s = Math.max(0, sec);
  const secHour = scale?.secHour > 0 ? scale.secHour : 3600;
  const secMin = scale?.secMinute > 0 ? scale.secMinute : 60;
  const secDay = scale?.secDay > 0 ? scale.secDay : null;
  if (secDay) {
    const d = Math.floor(tidy(s / secDay));
    const rest = s - d * secDay;
    const h = Math.floor(tidy(rest / secHour));
    const m = Math.floor(tidy((rest - h * secHour) / secMin));
    if (d >= 1) {
      if (d === 1) return h ? t("DSL.Duration.dayHours", { h }) : t("DSL.Duration.day");
      return h ? t("DSL.Duration.daysHours", { d, h }) : t("DSL.Duration.days", { d });
    }
    if (h >= 1) return m ? t("DSL.Duration.hoursMinutes", { h, m }) : t("DSL.Duration.hours", { h });
    if (m >= 1) return t("DSL.Duration.minutes", { m });
    return s > 0 ? t("DSL.Duration.underMinute") : t("DSL.Duration.zero");
  }
  const hours = s / 3600;
  if (hours >= 1) return t("DSL.Duration.worldHours", { h: formatNumber(hours, hours < 10 ? 1 : 0) });
  const m = Math.floor(tidy(s / 60));
  if (m >= 1) return t("DSL.Duration.minutes", { m });
  return s > 0 ? t("DSL.Duration.underMinute") : t("DSL.Duration.zero");
}

/** Window unit: calendar days when trusted, otherwise 3,600 s hours. */
export function windowUnit(scale) {
  if (scale?.secDay > 0) return { sec: scale.secDay, one: t("DSL.Unit.day"), many: t("DSL.Unit.days"), calendar: true };
  return { sec: 3600, one: t("DSL.Unit.hour"), many: t("DSL.Unit.hours"), calendar: false };
}
