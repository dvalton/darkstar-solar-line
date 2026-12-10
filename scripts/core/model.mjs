/**
 * Display model: turns a view (public projection or the GM's private view) plus the current
 * instant into text and geometry. Pure and deterministic: the same instant gives the same reading.
 */
import {
  finite,
  approachProgress,
  remainingStructure,
  timeLeft,
  readWindow,
  fraction,
  formatPercent,
  formatDuration,
  windowUnit
} from "./math.mjs";
import { nextMilestone, distanceTicks, distanceAt, logPosition, AU } from "./canon.mjs";
import { t } from "./i18n.mjs";

export const stateName = (s) => t(`DSL.State.${s}`);

/**
 * @param {object|null} view  validated public projection or GM private view
 * @param {number} now        absolute world instant
 * @param {{date:(t:number)=>string, scale:{secDay:number|null,secHour:number,secMinute:number}}} fmt
 */
export function buildModel(view, now, fmt) {
  if (!view) return { composition: "empty" };
  const isPrivate = view.private === true;
  const d = view.data ?? {};
  const scale = fmt?.scale ?? { secDay: null, secHour: 3600, secMinute: 60 };
  const date = (x) => (finite(x) && fmt?.date ? fmt.date(x) : "—");
  const dur = (s) => formatDuration(s, scale);
  const pct = (fr) => formatPercent(fr * 100);
  const warnings = [];
  if (isPrivate && view.pending?.length) {
    warnings.push(t("DSL.Hud.PrivateIncomplete", { fields: [...new Set(view.pending.map((p) => p.label))].join("; ") }));
  }
  const base = { state: view.state, stateName: stateName(view.state), private: isPrivate, seal: null, warnings, detail: [] };
  const row = (key, value) => ({ label: t(`DSL.Detail.${key}`), value });

  switch (view.state) {
    case "none":
      return {
        ...base,
        composition: "approach",
        label: t("DSL.Hud.LabelApproach"),
        main: t("DSL.Hud.NoForecast"),
        sub: null,
        scene: { kind: "approach", directional: true, scale: false, stranglet: null, window: null },
        sceneText: t("DSL.Hud.Scene.Unidentified"), // not named the stranglet until an exact date is published
        detail: [row("Reading", t("DSL.Detail.NoForecastReading")), row("Unit", "—"), row("Reference", t("DSL.Detail.NoneDisclosed"))]
      };

    case "forecast": {
      const u = windowUnit(scale);
      const w = readWindow(now, d.start, d.end, u.sec);
      const unitFor = (n) => (n === 1 ? u.one : u.many);
      let main;
      let reading;
      if (!w) {
        main = t("DSL.Hud.WindowUnset");
        reading = "—";
      } else if (w.phase === "before") {
        main = t("DSL.Hud.Between", { min: w.min, max: w.max, unit: unitFor(w.max) });
        reading = t("DSL.Detail.ReadingBetween", { min: w.min, max: w.max, unit: u.many });
      } else if (w.phase === "inside") {
        main = t("DSL.Hud.InsideWindow");
        reading = t("DSL.Detail.ReadingInside", { max: w.max, unit: unitFor(w.max) });
      } else {
        main = t("DSL.Hud.WindowClosed");
        reading = t("DSL.Detail.ReadingClosed");
      }
      const scaled = finite(d.origin) && finite(d.end) && d.end > d.origin && finite(d.start);
      const scene = scaled
        ? {
            kind: "approach",
            directional: false,
            scale: true,
            window: { from: fraction(d.start, d.origin, d.end), to: 1, haze: false },
            stranglet: { x: fraction(now, d.origin, d.end), estimated: true }
          }
        : { kind: "approach", directional: true, scale: false, stranglet: null, window: finite(d.start) ? { haze: true } : null };
      const detail = [
        row("Reading", reading),
        row("Unit", u.calendar ? t("DSL.Detail.UnitCalendarDays", { unit: u.many }) : t("DSL.Detail.UnitWorldHours")),
        row("ComputedFor", date(now))
      ];
      let sub = null;
      if (!isPrivate && finite(view.publishedAt)) {
        const passed = Math.max(0, now - view.publishedAt);
        if (view.revised) {
          detail.push(row("Forecast", t("DSL.Detail.RevisedOn", { rev: view.rev, date: date(view.publishedAt) })));
          sub = t("DSL.Hud.Revised");
          detail.push(row("Elapsed", t(passed > 0 ? "DSL.Detail.SinceRevisionOnlyTime" : "DSL.Detail.SinceRevision", { dur: dur(passed) })));
        } else {
          detail.push(row("Forecast", t("DSL.Detail.PublishedOn", { rev: view.rev, date: date(view.publishedAt) })));
          detail.push(row("Elapsed", passed > 0 ? t("DSL.Detail.SincePublication", { dur: dur(passed) }) : t("DSL.Detail.NoneSincePublication")));
        }
      }
      if (isPrivate && finite(d.start) && finite(d.end)) detail.push(row("WindowPrivate", `${date(d.start)} → ${date(d.end)}`));
      return {
        ...base,
        composition: "approach",
        label: t("DSL.Hud.LabelApproach"),
        main,
        sub,
        scene,
        sceneText: [scaled ? t("DSL.Hud.Scene.Estimated") : t("DSL.Hud.Scene.Unidentified"), t("DSL.Hud.Scene.Window")].join(" "),
        detail
      };
    }

    case "exact": {
      const left = timeLeft(now, d.impact);
      const prog = finite(d.origin) ? approachProgress(now, d.origin, d.impact) : null;
      let main;
      if (left === null) main = t("DSL.Hud.ImpactUnset");
      else if (left <= 0) main = t("DSL.Hud.DeadlineReached");
      else main = t("DSL.Hud.ImpactIn", { dur: dur(left) });
      const showMilestones = view.milestones === true && finite(d.impact);
      const next = showMilestones && left > 0 ? nextMilestone(now, d.impact) : null;
      const sub = [finite(d.impact) ? date(d.impact) : null, next ? t("DSL.Hud.NextMilestone", { name: t(`DSL.Milestone.${next.id}`), dur: dur(next.at - now) }) : null]
        .filter(Boolean)
        .join(" · ") || null;
      const detail = [
        row("Reading", left === null ? "—" : left <= 0 ? t("DSL.Detail.Reached") : t("DSL.Detail.Left", { dur: dur(left) })),
        row("Unit", scale.secDay ? t("DSL.Detail.UnitCalendarTime") : t("DSL.Detail.UnitWorldHours")),
        row("ImpactDate", date(d.impact)),
        row("ComputedFor", date(now))
      ];
      if (prog !== null) detail.push(row("Approach", t("DSL.Detail.PathFrom", { pct: pct(prog), date: date(d.origin) })));
      if (next) detail.push(row("NextMilestone", t("DSL.Detail.MilestoneAt", { name: t(`DSL.Milestone.${next.id}`), date: date(next.at), dur: dur(next.at - now) })));
      let scene;
      let sceneText;
      if (showMilestones) {
        // Log distance scale: the canon crossings spread out instead of piling up on the Sun.
        const dist = distanceAt(now, d.impact);
        scene = { kind: "approach", directional: false, scale: "log", window: null, ticks: distanceTicks(now, d.impact), stranglet: { x: logPosition(dist), estimated: false } };
        const au = dist / AU;
        const distText = au >= 10000 ? t("DSL.Detail.DistanceLy", { ly: (dist / 9.4607304725808e15).toFixed(2) }) : t("DSL.Detail.DistanceAu", { au: au >= 10 ? au.toFixed(0) : au.toFixed(3) });
        detail.push(row("Distance", distText), row("Scale", t("DSL.Detail.ScaleLog")));
        sceneText = t("DSL.Hud.Scene.LogScale", { dist: distText });
      } else if (prog !== null) {
        scene = { kind: "approach", directional: false, scale: true, window: null, stranglet: { x: prog, estimated: false } };
        sceneText = t("DSL.Hud.Scene.Located", { pct: pct(prog) });
      } else {
        scene = { kind: "approach", directional: true, scale: false, window: null, stranglet: null };
        sceneText = t("DSL.Hud.Scene.Directional");
      }
      return {
        ...base,
        composition: "approach",
        label: t("DSL.Hud.LabelApproach"),
        main,
        sub,
        scene,
        sceneText,
        detail
      };
    }

    case "impact": {
      const before = finite(d.impact) && now < d.impact;
      const p = before ? 100 : remainingStructure(now, d.impact, d.ejection);
      const left = timeLeft(now, d.ejection);
      let main;
      if (p === null) main = t("DSL.Hud.RemainingUnknown");
      else if (!before && p <= 0) main = t("DSL.Hud.Threshold");
      else main = t("DSL.Hud.Remaining", { pct: formatPercent(p), dur: dur(before ? d.ejection - d.impact : left) });
      return {
        ...base,
        composition: "structure",
        label: t("DSL.Hud.LabelStructure"),
        main,
        sub: null,
        seal: before ? t(isPrivate ? "DSL.Hud.SealPreview" : "DSL.Hud.SealBefore") : null,
        scene: { kind: "structure", pct: p },
        sceneText: t("DSL.Hud.Scene.Structure", { pct: p === null ? "—" : formatPercent(p) }),
        detail: [
          row("Reading", p === null ? "—" : t("DSL.Detail.StructureLeft", { pct: formatPercent(p) })),
          row("Unit", t("DSL.Detail.UnitLinear")),
          row("Impact", date(d.impact)),
          row("Ejection", date(d.ejection)),
          row("ComputedFor", date(now))
        ]
      };
    }
    default:
      return { composition: "empty" };
  }
}
