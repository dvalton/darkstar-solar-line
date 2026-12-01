/**
 * Calendar adapter. Consumes the calendar; is never the clock.
 *
 * - The base is always game.time.worldTime (absolute instant). No provider writes to time.
 * - Providers: "sc-reborn", "sc-original", "native" (v14 CalendarData) and "hours" (3,600 s).
 * - An external provider is used only when synchronisation with the world clock is MEASURED
 *   (provider timestamp === worldTime) and a date round trip is confirmed. Otherwise the adapter
 *   falls back to native and exposes a diagnostic to the GM only.
 *
 * The environment (game, SimpleCalendar) is injected so this runs in tests without Foundry.
 */
import { finite, formatNumber } from "../core/math.mjs";
import { t } from "../core/i18n.mjs";

export const ID_SC_REBORN = "foundryvtt-simple-calendar-reborn";
export const ID_SC_ORIGINAL = "foundryvtt-simple-calendar";

const pad = (v) => String(v).padStart(2, "0");
const ints = (...v) => v.every((x) => Number.isInteger(x));

/* ------------------------------------------------------------------ native */
export class NativeProvider {
  constructor(cal, localize = (s) => s) {
    this.id = "native";
    this.name = t("DSL.Time.Native");
    this.cal = cal;
    this.localize = localize;
  }
  get scale() {
    const d = this.cal?.days ?? {};
    const secMinute = finite(d.secondsPerMinute) && d.secondsPerMinute > 0 ? d.secondsPerMinute : null;
    const secHour = secMinute && finite(d.minutesPerHour) && d.minutesPerHour > 0 ? secMinute * d.minutesPerHour : null;
    const secDay = secHour && finite(d.hoursPerDay) && d.hoursPerDay > 0 ? secHour * d.hoursPerDay : null;
    return { secDay, secHour: secHour ?? 3600, secMinute: secMinute ?? 60, hoursPerDay: d.hoursPerDay, minutesPerHour: d.minutesPerHour };
  }
  get yearZero() {
    const z = this.cal?.years?.yearZero;
    return finite(z) ? z : 0;
  }
  _months() {
    const v = this.cal?.months?.values;
    return Array.isArray(v) ? v : Array.isArray(v?.contents) ? v.contents : null;
  }
  available() {
    if (!this.cal || typeof this.cal.timeToComponents !== "function" || typeof this.cal.componentsToTime !== "function") return false;
    const m = this._months();
    return !!(m && m.length && this.scale.secDay);
  }
  _leap(internalYear) {
    try {
      return typeof this.cal.isLeapYear === "function" ? !!this.cal.isLeapYear(internalYear) : false;
    } catch {
      return false;
    }
  }
  months(year) {
    const leap = this._leap(year - this.yearZero);
    return (this._months() ?? []).map((m) => ({ name: this.localize(m.name ?? "?"), days: leap && finite(m.leapDays) ? m.leapDays : m.days }));
  }
  components(time) {
    const c = this.cal.timeToComponents(time);
    return { year: c.year + this.yearZero, month: c.month + 1, day: c.dayOfMonth + 1, hour: c.hour, minute: c.minute, second: c.second };
  }
  toInstant({ year, month, day, hour = 0, minute = 0, second = 0 }) {
    if (!ints(year, month, day, hour, minute, second)) return { ok: false, error: t("DSL.Error.Integers") };
    const months = this.months(year);
    const s = this.scale;
    if (month < 1 || month > months.length) return { ok: false, error: t("DSL.Error.NoMonth") };
    if (day < 1 || day > months[month - 1].days) return { ok: false, error: t("DSL.Error.NoDay", { n: months[month - 1].days }) };
    if (hour < 0 || (finite(s.hoursPerDay) && hour >= s.hoursPerDay)) return { ok: false, error: t("DSL.Error.HourRange", { max: (s.hoursPerDay ?? 24) - 1 }) };
    if (minute < 0 || (finite(s.minutesPerHour) && minute >= s.minutesPerHour)) return { ok: false, error: t("DSL.Error.MinuteRange") };
    let doy = day - 1;
    for (let i = 0; i < month - 1; i++) doy += months[i].days;
    const time = this.cal.componentsToTime({ year: year - this.yearZero, day: doy, hour, minute, second });
    if (!finite(time)) return { ok: false, error: t("DSL.Error.NotConverted") };
    const back = this.components(time);
    if (back.year !== year || back.month !== month || back.day !== day || back.hour !== hour || back.minute !== minute) {
      return { ok: false, error: t("DSL.Error.RoundTrip") };
    }
    return { ok: true, t: time };
  }
  format(time) {
    const c = this.components(time);
    const m = this.months(c.year)[c.month - 1];
    return `${c.day} ${m?.name ?? c.month} ${c.year}, ${pad(c.hour)}:${pad(c.minute)}`;
  }
  coreReading(time) {
    try {
      return typeof this.cal.format === "function" ? String(this.cal.format(time)) : null;
    } catch {
      return null;
    }
  }
  /** Round trip of the current instant: components → instant must give back the same second. */
  confirmConverter(now) {
    try {
      const c = this.cal.timeToComponents(now);
      return this.cal.componentsToTime({ year: c.year, day: c.day, hour: c.hour, minute: c.minute, second: c.second }) === now;
    } catch {
      return false;
    }
  }
}

/* --------------------------------------------------------- simple calendar */
export class SimpleCalendarProvider {
  constructor(api, variant) {
    this.api = api;
    this.id = variant; // "sc-reborn" | "sc-original"
    this.name = t(variant === "sc-reborn" ? "DSL.Time.Reborn" : "DSL.Time.Original");
  }
  available() {
    const a = this.api;
    return !!(a && ["timestamp", "timestampToDate", "dateToTimestamp", "getAllMonths", "getTimeConfiguration"].every((f) => typeof a[f] === "function"));
  }
  get scale() {
    let tc = null;
    try {
      tc = this.api.getTimeConfiguration();
    } catch {
      tc = null;
    }
    const secMinute = tc?.secondsInMinute > 0 ? tc.secondsInMinute : null;
    const secHour = secMinute && tc?.minutesInHour > 0 ? secMinute * tc.minutesInHour : null;
    const secDay = secHour && tc?.hoursInDay > 0 ? secHour * tc.hoursInDay : null;
    return { secDay, secHour: secHour ?? 3600, secMinute: secMinute ?? 60, hoursPerDay: tc?.hoursInDay, minutesPerHour: tc?.minutesInHour };
  }
  integration() {
    try {
      const c = this.api.getCurrentCalendar?.();
      return c?.general?.gameWorldTimeIntegration ?? c?.generalSettings?.gameWorldTimeIntegration ?? null;
    } catch {
      return null;
    }
  }
  measureSync(now) {
    let ts;
    try {
      ts = this.api.timestamp();
    } catch {
      ts = NaN;
    }
    if (!finite(ts)) return { state: "unmeasurable", diff: null };
    return { state: ts === now ? "verified" : "diverged", diff: ts - now };
  }
  months() {
    try {
      return (this.api.getAllMonths() ?? []).map((m) => ({
        name: m.name ?? String(m.numericRepresentation ?? "?"),
        days: Math.max(m.numberOfDays ?? 0, m.numberOfLeapYearDays ?? 0)
      }));
    } catch {
      return [];
    }
  }
  components(time) {
    const d = this.api.timestampToDate(time);
    return { year: d.year, month: d.month + 1, day: d.day + 1, hour: d.hour, minute: d.minute, second: d.second };
  }
  toInstant({ year, month, day, hour = 0, minute = 0, second = 0 }) {
    if (!ints(year, month, day, hour, minute, second)) return { ok: false, error: t("DSL.Error.Integers") };
    if (month < 1 || month > this.months().length) return { ok: false, error: t("DSL.Error.NoMonth") };
    let time;
    try {
      time = this.api.dateToTimestamp({ year, month: month - 1, day: day - 1, hour, minute, seconds: second });
    } catch {
      time = NaN;
    }
    if (!finite(time)) return { ok: false, error: t("DSL.Error.NotConverted") };
    const same = (x) => {
      const v = this.components(x);
      return v.year === year && v.month === month && v.day === day && v.hour === hour && v.minute === minute;
    };
    if (same(time)) return { ok: true, t: time };
    // Simple Calendar (Reborn 2.6.x and the original) clamps the day using the leap state of the
    // calendar's CURRENT year before switching to the requested year, so e.g. 29 Feb 2508 becomes
    // 28 Feb when the world is in 2026. Convert the previous day and add one calendar day instead,
    // and accept it only if the round trip confirms the requested date.
    if (day > 1 && this.scale.secDay) {
      const prev = this.toInstant({ year, month, day: day - 1, hour, minute, second });
      if (prev.ok && same(prev.t + this.scale.secDay)) return { ok: true, t: prev.t + this.scale.secDay };
    }
    return { ok: false, error: t("DSL.Error.RoundTrip") };
  }
  format(time) {
    try {
      const d = this.api.timestampToDate(time);
      if (d?.display?.date) return `${d.display.date}${d.display.time ? `, ${d.display.time}` : ""}`;
      return `${d.year}-${pad(d.month + 1)}-${pad(d.day + 1)}, ${pad(d.hour)}:${pad(d.minute)}`;
    } catch {
      return "—";
    }
  }
  confirmConverter(now) {
    try {
      const d = this.api.timestampToDate(now);
      return this.api.dateToTimestamp({ year: d.year, month: d.month, day: d.day, hour: d.hour, minute: d.minute, seconds: d.second }) === now;
    } catch {
      return false;
    }
  }
}

/* ------------------------------------------------------------------- hours */
export class HoursProvider {
  constructor() {
    this.id = "hours";
    this.name = t("DSL.Time.Hours");
  }
  available() {
    return true;
  }
  get scale() {
    return { secDay: null, secHour: 3600, secMinute: 60 };
  }
  months() {
    return [];
  }
  toInstant({ hours }) {
    if (!finite(hours)) return { ok: false, error: t("DSL.Error.WorldHours") };
    return { ok: true, t: Math.round(hours * 3600) };
  }
  components(time) {
    return { hours: time / 3600 };
  }
  format(time) {
    return t("DSL.Time.WorldHour", { h: formatNumber(time / 3600, 2) });
  }
  confirmConverter() {
    return true;
  }
}

/* ------------------------------------------------------------- adapter */
export class TimeAdapter {
  /** @param {{game:object, SimpleCalendar?:object, localize?:Function, preference?:()=>string}} env */
  constructor(env) {
    this.env = env;
    this.provider = new HoursProvider();
    this.diagnostic = null;
    this.reevaluate();
  }
  now() {
    const v = this.env.game?.time?.worldTime;
    return finite(v) ? v : 0;
  }
  _active(id) {
    return !!this.env.game?.modules?.get?.(id)?.active;
  }
  reevaluate() {
    const now = this.now();
    const pref = this.env.preference?.() ?? "auto";
    const native = new NativeProvider(this.env.game?.time?.calendar, this.env.localize);
    const nativeOk = native.available() && native.confirmConverter(now);
    const fallback = nativeOk ? native : new HoursProvider();
    const diag = { preference: pref, provider: null, name: null, external: null, sync: "notApplicable", diff: null, integration: null, converter: null, instruction: null, note: null };

    let chosen = fallback;
    if (pref === "hours") chosen = new HoursProvider();
    else if (pref === "native") {
      if (!nativeOk) diag.note = t("DSL.Time.NativeFailed");
    } else {
      const variant = this._active(ID_SC_REBORN) ? "sc-reborn" : this._active(ID_SC_ORIGINAL) ? "sc-original" : null;
      if (variant) {
        const sc = new SimpleCalendarProvider(this.env.SimpleCalendar?.api, variant);
        const names = { ext: sc.name, fallback: fallback.name };
        diag.external = sc.name;
        if (!sc.available()) {
          diag.sync = "unmeasurable";
          diag.note = t("DSL.Time.ApiMissing", names);
        } else {
          const s = sc.measureSync(now);
          diag.sync = s.state;
          diag.diff = s.diff;
          diag.integration = sc.integration();
          const conv = sc.confirmConverter(now);
          diag.converter = conv ? "confirmed" : "failed";
          if (s.state === "verified" && conv && sc.scale.secDay) {
            chosen = sc;
            if (variant === "sc-original") diag.note = t("DSL.Time.OriginalNote");
          } else if (s.state === "diverged") {
            diag.instruction = t("DSL.Time.SyncInstruction");
            diag.note = t("DSL.Time.Diverged", { ...names, diff: s.diff });
          } else if (!conv) diag.note = t("DSL.Time.RoundTripFailed", names);
          else diag.note = t("DSL.Time.Unmeasurable", names);
        }
      }
      if (!nativeOk && chosen === fallback) diag.note = [diag.note, t("DSL.Time.NativeFailed")].filter(Boolean).join(" ");
    }
    if (chosen.id === "native") diag.converter = diag.converter ?? "confirmed";
    diag.provider = chosen.id;
    diag.name = chosen.name;
    this.provider = chosen;
    this.diagnostic = diag;
    return diag;
  }
  get scale() {
    return this.provider.scale;
  }
  format(time) {
    if (!finite(time)) return "—";
    try {
      return this.provider.format(time);
    } catch {
      return new HoursProvider().format(time);
    }
  }
  fmt() {
    return { date: (x) => this.format(x), scale: this.scale };
  }
}
