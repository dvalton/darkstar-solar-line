/**
 * Canon timeline of the Darkstar campaign (hard-coded).
 *
 * Canon (campaign files):
 *   - launch: 25 December 2505
 *   - travel: about 24 light-years at about the speed of light → about 24 years
 *     (24 × 365 + 6 leap days = 8,766 days)
 *   - impact: 25 December 2529
 * Estimated (earlier conversation, not in the files): the Sun is destroyed two to three weeks after
 * impact → 8–15 January 2530.
 * Not canon (table choice): the forecast window runs from 1 January 2529 to 31 December 2530.
 *
 * Invented details, fixed here so every number is reproducible:
 *   - launch 2505-12-25 04:12:00 UTC, impact 2529-12-25 19:33:00 UTC (8,766 days 15 h 21 min)
 *   - distance 23.96 ly, so the speed follows from the two dates: ≈ 0.99826 c
 *   - ejection 2530-01-11 18:00:00 UTC (≈ 16.9 days after impact)
 *
 * All instants are in the Sun's rest frame (the campaign's frame). The path is radial: a crossing
 * milestone is the moment the stranglet crosses the sphere of that radius around the Sun.
 */
import { finite, clamp } from "./math.mjs";

export const C = 299_792_458; // m/s
export const AU = 149_597_870_700; // m
export const JULIAN_YEAR = 365.25 * 86400; // s (light-year definition)
export const LY = C * JULIAN_YEAR; // m
export const SUN_RADIUS = 695_700_000; // m (IAU nominal)

const at = (year, month, day, hour = 0, minute = 0, second = 0) => Object.freeze({ year, month, day, hour, minute, second });

/** Civil instants, Gregorian UTC. */
export const CANON = Object.freeze({
  launch: at(2505, 12, 25, 4, 12),
  impact: at(2529, 12, 25, 19, 33),
  ejection: at(2530, 1, 11, 18, 0),
  windowStart: at(2529, 1, 1),
  windowEnd: at(2530, 12, 31, 23, 59, 59),
  distanceLy: 23.96
});

/** Radii (AU) of the spheres the stranglet crosses, with HUD tick labels. */
export const CROSSINGS = Object.freeze([
  { id: "oortOuter", au: 100_000, tick: "Oort" },
  { id: "oortInner", au: 2_000, tick: "Inner Oort" },
  { id: "heliopause", au: 120, tick: "Heliopause" },
  { id: "kuiper", au: 50, tick: "" },
  { id: "neptune", au: 30.07, tick: "Nep" },
  { id: "jupiter", au: 5.2044, tick: "Jup" },
  { id: "earth", au: 1, tick: "Earth" },
  { id: "mercury", au: 0.387098, tick: "Merc" }
]);

/* ------------------------------------------------------ proleptic Gregorian (UTC) */
// Howard Hinnant's days_from_civil / civil_from_days.
export function daysFromCivil(y, m, d) {
  y -= m <= 2 ? 1 : 0;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

export function civilFromDays(z) {
  z += 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp + (mp < 10 ? 3 : -9);
  return { year: era * 400 + yoe + (m <= 2 ? 1 : 0), month: m, day: d };
}

/** Seconds since 1970-01-01 UTC of Gregorian components (internal arithmetic only). */
export function gregorianSeconds(c) {
  return daysFromCivil(c.year, c.month, c.day) * 86400 + (c.hour ?? 0) * 3600 + (c.minute ?? 0) * 60 + (c.second ?? 0);
}

export function gregorianAdd(c, seconds) {
  const s = gregorianSeconds(c) + seconds;
  const days = Math.floor(s / 86400);
  const rem = s - days * 86400;
  return { ...civilFromDays(days), hour: Math.floor(rem / 3600), minute: Math.floor((rem % 3600) / 60), second: rem % 60 };
}

export function formatGregorian(c) {
  const p = (n, w = 2) => String(n).padStart(w, "0");
  return `${c.year}-${p(c.month)}-${p(c.day)} ${p(c.hour)}:${p(c.minute)}:${p(c.second)}`;
}

/* ------------------------------------------------------------------ physics */
export function canonPhysics(canon = CANON) {
  const d = canon.distanceLy * LY;
  const travel = gregorianSeconds(canon.impact) - gregorianSeconds(canon.launch); // launch → photosphere
  const v = (d - SUN_RADIUS) / travel;
  const beta = v / C;
  const gamma = 1 / Math.sqrt(1 - beta * beta);
  return {
    d,
    v,
    beta,
    gamma,
    travel,
    travelDays: travel / 86400,
    travelYears: travel / JULIAN_YEAR,
    properYears: travel / gamma / JULIAN_YEAR,
    ejectionAfter: gregorianSeconds(canon.ejection) - gregorianSeconds(canon.impact)
  };
}

/**
 * Every canon event as whole seconds relative to the impact (negative = before), chronological.
 * "detection" is when light from the launch itself reaches the Sun: the earliest the event could be seen.
 */
export function canonEvents(canon = CANON) {
  const { d, v, travel } = canonPhysics(canon);
  const rel = (c) => gregorianSeconds(c) - gregorianSeconds(canon.impact);
  const list = [
    { id: "launch", rel: -Math.round(travel), kind: "event" },
    { id: "detection", rel: -Math.round(travel - d / C), kind: "event" },
    ...CROSSINGS.map((x) => ({ id: x.id, rel: -Math.round((x.au * AU - SUN_RADIUS) / v), kind: "crossing", au: x.au, tick: x.tick })),
    { id: "photosphere", rel: 0, kind: "event" },
    { id: "ejection", rel: rel(canon.ejection), kind: "event" }
  ];
  return list.sort((a, b) => a.rel - b.rel);
}

/** Approach milestones anchored on an impact instant (everything up to and including the impact). */
export function milestonesFromImpact(impact, canon = CANON) {
  if (!finite(impact)) return [];
  return canonEvents(canon)
    .filter((e) => e.rel <= 0)
    .map((e) => ({ ...e, at: impact + e.rel }));
}

/** Next milestone strictly after now, excluding launch and the impact itself. */
export function nextMilestone(now, impact, canon = CANON) {
  if (!finite(now) || !finite(impact)) return null;
  return milestonesFromImpact(impact, canon).find((m) => m.id !== "launch" && m.id !== "photosphere" && m.at > now) ?? null;
}

/* ------------------------------------------------------- logarithmic distance scale */
/** Distance (m) from the Sun's centre at a given instant, from the impact and the canon speed. */
export function distanceAt(now, impact, canon = CANON) {
  if (!finite(now) || !finite(impact)) return null;
  const { d, v } = canonPhysics(canon);
  return Math.min(d, Math.max(SUN_RADIUS, SUN_RADIUS + v * (impact - now)));
}

/** Position 0..1 on a log10 distance scale from the launch distance (0) to the photosphere (1). */
export function logPosition(distance, canon = CANON) {
  if (!finite(distance)) return null;
  const top = Math.log10(canon.distanceLy * LY);
  const bottom = Math.log10(SUN_RADIUS);
  return clamp((top - Math.log10(Math.max(SUN_RADIUS, distance))) / (top - bottom), 0, 1);
}

/** Ticks for the approach bar on the log distance scale. */
export function distanceTicks(now, impact, canon = CANON) {
  const next = nextMilestone(now, impact, canon);
  return CROSSINGS.map((x) => {
    const when = impact - Math.round((x.au * AU - SUN_RADIUS) / canonPhysics(canon).v);
    return { id: x.id, x: logPosition(x.au * AU, canon), label: x.tick, passed: finite(now) && now >= when, next: next?.id === x.id };
  });
}

/* ------------------------------------------------------- converting canon to world time */
const GREGORIAN_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/**
 * Proves (by round trips) that the active calendar provider is Gregorian with 24 h days, so canon
 * civil dates convert exactly. Never assumed: if any check fails, the GM anchors the launch by hand.
 * provider: { scale, toInstant({year,month,day,hour,minute,second}), components(t) }
 */
export function verifyGregorian(provider, canon = CANON) {
  const fail = (reason) => ({ ok: false, reason });
  if (!provider || typeof provider.toInstant !== "function") return fail("no date converter");
  const s = provider.scale ?? {};
  if (s.secDay !== 86400 || s.secHour !== 3600 || s.secMinute !== 60) return fail("days are not 24 h of 3,600 s");
  const y = canon.launch.year;
  for (let m = 1; m <= 12; m++) {
    if (!provider.toInstant({ year: y, month: m, day: GREGORIAN_DAYS[m - 1] }).ok) return fail(`month ${m} is shorter than Gregorian`);
    if (provider.toInstant({ year: y, month: m, day: GREGORIAN_DAYS[m - 1] + 1 }).ok) return fail(`month ${m} is longer than Gregorian`);
  }
  const leapYear = y % 4 === 0 ? y : y + (4 - (y % 4));
  if (!provider.toInstant({ year: leapYear, month: 2, day: 29 }).ok) return fail("no Gregorian leap day");
  const anchor = provider.toInstant({ ...canon.launch });
  if (!anchor.ok) return fail("launch date not representable");
  for (const key of ["impact", "ejection", "windowEnd"]) {
    const expected = canon[key];
    const got = provider.components(anchor.t + gregorianSeconds(expected) - gregorianSeconds(canon.launch));
    for (const k of ["year", "month", "day", "hour", "minute", "second"]) {
      if (got?.[k] !== expected[k]) return fail("leap years do not follow the Gregorian rule");
    }
  }
  return { ok: true, anchor: anchor.t };
}

/**
 * Canon schedule as world instants. Gregorian calendars: anchored on the canon launch date.
 * Otherwise: anchored on the GM's launch date (any calendar), every event offset in elapsed seconds.
 */
export function canonInstants({ provider, launchAnchor = null, canon = CANON }) {
  const g = verifyGregorian(provider, canon);
  const anchor = g.ok ? g.anchor : finite(launchAnchor) ? launchAnchor : null;
  if (anchor === null) return { ok: false, gregorian: false, reason: g.reason };
  const off = (c) => gregorianSeconds(c) - gregorianSeconds(canon.launch);
  return {
    ok: true,
    gregorian: g.ok,
    reason: g.ok ? null : g.reason,
    origin: anchor,
    impact: anchor + off(canon.impact),
    ejection: anchor + off(canon.ejection),
    windowStart: anchor + off(canon.windowStart),
    windowEnd: anchor + off(canon.windowEnd)
  };
}
