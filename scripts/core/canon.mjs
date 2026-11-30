/**
 * Canon timeline of the Darkstar campaign.
 *
 * Canon: the shot was fired on 25 December 2505 from a region about 24 light-years from the Sun,
 * travelling at nearly the speed of light. The exact figures used for the computation are fixed here:
 *   distance 23.87 ly, speed 0.998 c, launch 2505-12-25 00:00:00 UTC.
 *
 * All instants are in the Sun's rest frame (the campaign's frame). The path is taken as radial, so a
 * milestone is the moment the stranglet crosses the sphere of that radius around the Sun.
 * Everything is expressed as seconds BEFORE the impact, so it works on any calendar: only the impact
 * (or the launch anchor) needs to be a world instant.
 */
import { finite } from "./math.mjs";

export const C = 299_792_458; // m/s
export const AU = 149_597_870_700; // m
export const JULIAN_YEAR = 365.25 * 86400; // s (light-year definition)
export const LY = C * JULIAN_YEAR; // m
export const SUN_RADIUS = 695_700_000; // m (IAU nominal)

export const CANON = Object.freeze({
  launch: Object.freeze({ year: 2505, month: 12, day: 25, hour: 0, minute: 0, second: 0 }), // UTC, Gregorian
  distanceLy: 23.87,
  beta: 0.998
});

/** Radii (AU) of the spheres the stranglet crosses on its way in. */
export const CROSSINGS = Object.freeze([
  { id: "oortOuter", au: 100_000 },
  { id: "oortInner", au: 2_000 },
  { id: "heliopause", au: 120 },
  { id: "kuiper", au: 50 },
  { id: "neptune", au: 30.07 },
  { id: "jupiter", au: 5.2044 },
  { id: "earth", au: 1 },
  { id: "mercury", au: 0.387098 }
]);

export function canonPhysics(canon = CANON) {
  const d = canon.distanceLy * LY;
  const v = canon.beta * C;
  const travel = (d - SUN_RADIUS) / v; // launch → photosphere, seconds
  const gamma = 1 / Math.sqrt(1 - canon.beta * canon.beta);
  return { d, v, travel, gamma, travelYears: travel / JULIAN_YEAR, properYears: travel / gamma / JULIAN_YEAR };
}

/**
 * Milestones as whole seconds before the impact, in chronological order.
 * "detection" is when light from the launch itself reaches the Sun: the earliest moment the event
 * could be seen from the inner system.
 */
export function canonOffsets(canon = CANON) {
  const { d, v, travel } = canonPhysics(canon);
  const list = [
    { id: "launch", before: Math.round(travel) },
    { id: "detection", before: Math.round(travel - d / C) },
    ...CROSSINGS.map((x) => ({ id: x.id, before: Math.round((x.au * AU - SUN_RADIUS) / v) })),
    { id: "photosphere", before: 0 }
  ];
  return list.sort((a, b) => b.before - a.before);
}

export function milestonesFromImpact(impact, canon = CANON) {
  if (!finite(impact)) return [];
  return canonOffsets(canon).map((m) => ({ id: m.id, at: impact - m.before }));
}

/** Next milestone strictly after now, excluding launch and the impact itself. */
export function nextMilestone(now, impact, canon = CANON) {
  if (!finite(now) || !finite(impact)) return null;
  return milestonesFromImpact(impact, canon).find((m) => m.id !== "launch" && m.id !== "photosphere" && m.at > now) ?? null;
}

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

/** Adds seconds to Gregorian UTC components. */
export function gregorianAdd(c, seconds) {
  const base = daysFromCivil(c.year, c.month, c.day) * 86400 + (c.hour ?? 0) * 3600 + (c.minute ?? 0) * 60 + (c.second ?? 0);
  const s = base + seconds;
  const days = Math.floor(s / 86400);
  const rem = s - days * 86400;
  return { ...civilFromDays(days), hour: Math.floor(rem / 3600), minute: Math.floor((rem % 3600) / 60), second: rem % 60 };
}

export function formatGregorian(c) {
  const p = (n, w = 2) => String(n).padStart(w, "0");
  return `${c.year}-${p(c.month)}-${p(c.day)} ${p(c.hour)}:${p(c.minute)}:${p(c.second)}`;
}

const GREGORIAN_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/**
 * Proves (by round trips) that the active calendar provider is Gregorian with 24 h days, so canon
 * civil dates can be converted. Never assumed: if any check fails, the GM anchors the launch by hand.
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
  const leapYear = y + (4 - (y % 4)) % 4 || y + 4;
  if (!provider.toInstant({ year: leapYear, month: 2, day: 29 }).ok) return fail("no Gregorian leap day");
  const anchor = provider.toInstant({ ...canon.launch });
  if (!anchor.ok) return fail("launch date not representable");
  const offset = canonOffsets(canon)[0].before; // launch → impact
  const expected = gregorianAdd(canon.launch, offset);
  const got = provider.components(anchor.t + offset);
  for (const k of ["year", "month", "day", "hour", "minute", "second"]) {
    if (got?.[k] !== expected[k]) return fail("leap years do not follow the Gregorian rule");
  }
  return { ok: true, anchor: anchor.t };
}

/**
 * Canon schedule (origin = launch, impact = photosphere) as world instants.
 * Gregorian calendars: anchored on the canon launch date. Otherwise the GM's origin is the anchor.
 */
export function canonSchedule({ provider, origin = null, canon = CANON }) {
  const g = verifyGregorian(provider, canon);
  const travel = canonOffsets(canon)[0].before;
  if (g.ok) return { ok: true, gregorian: true, origin: g.anchor, impact: g.anchor + travel };
  if (finite(origin)) return { ok: true, gregorian: false, reason: g.reason, origin, impact: origin + travel };
  return { ok: false, gregorian: false, reason: g.reason };
}
