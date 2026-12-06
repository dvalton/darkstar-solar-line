/**
 * Test doubles. They are NOT Foundry or Simple Calendar: they reproduce only the public signatures
 * the module uses (v14 CalendarData and SimpleCalendar.api 2.6.x) so the logic runs deterministically.
 */
import { createController } from "../scripts/core/controller.mjs";

export const DAY = 86400;

/** CalendarData-like: fixed months, no leap years. */
export function createCalendar({ months, hoursPerDay = 24, minutesPerHour = 60, secondsPerMinute = 60, yearZero = 0 } = {}) {
  const values = months ?? Array.from({ length: 12 }, (_, i) => ({ name: `Month ${i + 1}`, days: 30, ordinal: i + 1 }));
  const secMin = secondsPerMinute;
  const secHour = secMin * minutesPerHour;
  const secDay = secHour * hoursPerDay;
  const daysYear = values.reduce((a, m) => a + m.days, 0);
  return {
    days: { hoursPerDay, minutesPerHour, secondsPerMinute, daysPerYear: daysYear, values: [] },
    months: { values },
    years: { yearZero },
    isLeapYear: () => false,
    timeToComponents(t = 0) {
      const year = Math.floor(t / (daysYear * secDay));
      let r = t - year * daysYear * secDay;
      const day = Math.floor(r / secDay);
      r -= day * secDay;
      const hour = Math.floor(r / secHour);
      r -= hour * secHour;
      const minute = Math.floor(r / secMin);
      const second = r - minute * secMin;
      let m = 0;
      let d = day;
      while (m < values.length - 1 && d >= values[m].days) d -= values[m++].days;
      return { year, day, month: m, dayOfMonth: d, hour, minute, second, leapYear: false };
    },
    componentsToTime({ year = 0, day = 0, hour = 0, minute = 0, second = 0 }) {
      return (year * daysYear + day) * secDay + hour * secHour + minute * secMin + second;
    },
    format(t) {
      const c = this.timeToComponents(t);
      return `${c.year}-${c.month + 1}-${c.dayOfMonth + 1} ${c.hour}:${c.minute}`;
    }
  };
}

/** CalendarData-like proleptic Gregorian calendar (UTC), worldTime 0 = 1970-01-01, yearZero 1970. */
export function createGregorianCalendar() {
  const names = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const days = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const leap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  return {
    days: { hoursPerDay: 24, minutesPerHour: 60, secondsPerMinute: 60, values: [] },
    months: { values: names.map((name, i) => ({ name, days: days[i], leapDays: i === 1 ? 29 : days[i], ordinal: i + 1 })) },
    years: { yearZero: 1970 },
    isLeapYear: (y) => leap(y + 1970),
    timeToComponents(t = 0) {
      const d = new Date(t * 1000);
      const start = Date.UTC(d.getUTCFullYear(), 0, 1) / 1000;
      return {
        year: d.getUTCFullYear() - 1970,
        day: Math.floor((t - start) / 86400),
        month: d.getUTCMonth(),
        dayOfMonth: d.getUTCDate() - 1,
        hour: d.getUTCHours(),
        minute: d.getUTCMinutes(),
        second: d.getUTCSeconds(),
        leapYear: leap(d.getUTCFullYear())
      };
    },
    componentsToTime({ year = 0, day = 0, hour = 0, minute = 0, second = 0 }) {
      const y = new Date(0);
      y.setUTCFullYear(year + 1970, 0, 1);
      return Math.round(y.getTime() / 1000) + day * 86400 + hour * 3600 + minute * 60 + second;
    },
    format(t) {
      return new Date(t * 1000).toISOString();
    }
  };
}

/** Simulated SimpleCalendar.api on top of a calendar, with an optional offset (desync). */
export function createSimpleCalendar(cal, game, { offset = 0, broken = false, currentYearLeapBug = false } = {}) {
  const yz = cal.years?.yearZero ?? 0;
  const api = {
    timestamp: () => game.time.worldTime + offset,
    timestampToDate(ts) {
      const c = cal.timeToComponents(ts);
      return {
        year: c.year + yz,
        month: c.month,
        day: c.dayOfMonth,
        hour: c.hour,
        minute: c.minute,
        second: c.second,
        display: { date: `${cal.months.values[c.month].name} ${c.dayOfMonth + 1}, ${c.year + yz}`, time: `${String(c.hour).padStart(2, "0")}:${String(c.minute).padStart(2, "0")}` }
      };
    },
    dateToTimestamp({ year = 0, month = 0, day = 0, hour = 0, minute = 0, seconds = 0 }) {
      const leap = cal.isLeapYear?.(year - yz);
      if (currentYearLeapBug) {
        // Reproduces SC's DateToTimestamp: the day is clamped with the CURRENT year's month length.
        const cur = cal.timeToComponents(game.time.worldTime);
        const m = cal.months.values[month];
        const len = cal.isLeapYear?.(cur.year) ? m.leapDays ?? m.days : m.days;
        if (day >= len) day = len - 1;
      }
      let doy = day;
      for (let i = 0; i < month; i++) doy += leap ? cal.months.values[i].leapDays ?? cal.months.values[i].days : cal.months.values[i].days;
      return cal.componentsToTime({ year: year - yz, day: doy, hour, minute, second: seconds });
    },
    getAllMonths: () => cal.months.values.map((m) => ({ name: m.name, numberOfDays: m.days, numberOfLeapYearDays: m.leapDays ?? m.days })),
    getTimeConfiguration: () => ({ hoursInDay: cal.days.hoursPerDay, minutesInHour: cal.days.minutesPerHour, secondsInMinute: cal.days.secondsPerMinute }),
    getCurrentCalendar: () => ({ general: { gameWorldTimeIntegration: offset ? "none" : "mixed" } })
  };
  if (broken) delete api.dateToTimestamp;
  return { api };
}

export function createGame({ cal, active = [], worldTime = 0 } = {}) {
  return { time: { worldTime, calendar: cal }, modules: { get: (id) => (active.includes(id) ? { active: true } : undefined) } };
}

/**
 * "Server" with compartments: world (shared with everyone), user (per account) and sessions with
 * their own client storage. Records who receives each change.
 */
export function createServer() {
  const world = { public: null, dscPublic: { enabled: false, signals: [] }, crisisPublic: null, freemanPublic: null };
  const user = {};
  const sessions = new Set();
  const worldWrites = [];
  return {
    world,
    user,
    worldWrites,
    session(userId, { gm, canon }) {
      const client = new Map();
      const received = [];
      const s = { userId, gm, client, received };
      sessions.add(s);
      const writeWorld = (k, v) => {
        world[k] = structuredClone(v);
        worldWrites.push({ by: userId, k });
        for (const other of sessions) other.received.push({ k, v: structuredClone(v) });
      };
      const store = {
        publicState: { read: () => structuredClone(world.public), write: async (v) => writeWorld("public", v) },
        dscPublic: { read: () => structuredClone(world.dscPublic), write: async (v) => writeWorld("dscPublic", v) },
        crisisPublic: { read: () => structuredClone(world.crisisPublic), write: async (v) => writeWorld("crisisPublic", v) },
        freemanPublic: { read: () => structuredClone(world.freemanPublic), write: async (v) => writeWorld("freemanPublic", v) },
        private: {
          read: () => structuredClone(user[userId]?.private ?? null),
          write: async (v) => {
            (user[userId] ??= {}).private = structuredClone(v);
          }
        },
        prefs: { read: (k) => client.get(k), write: async (k, v) => void client.set(k, v) }
      };
      let n = 0;
      s.ctrl = createController({ store, isGM: () => gm, makeId: () => `id${++n}`, ...(canon ? { canon } : {}) });
      s.close = () => sessions.delete(s);
      return s;
    }
  };
}
