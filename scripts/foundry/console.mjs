/**
 * GM-only console (ApplicationV2, no external templates).
 * Visual separation: the private panel ("GM view" + schedule) and the publishing panel
 * ("Party view" + preview + Apply/Cancel).
 */
import { STATES, finite, formatDuration } from "../core/math.mjs";
import { fieldLabel, normalizePrivate, DSC_DIMENSIONS, DSC_STATES } from "../core/projection.mjs";
import { buildModel, stateName } from "../core/model.mjs";
import { renderStrip, esc } from "../core/render.mjs";
import { CANON, canonPhysics, canonEvents, formatGregorian } from "../core/canon.mjs";
import { t } from "../core/i18n.mjs";
import { MOD } from "./storage.mjs";

const DATE_FIELDS = ["origin", "windowStart", "windowEnd", "impact", "ejection"];

export function createConsoleClass({ ctrl, time, onChange }) {
  const { ApplicationV2 } = foundry.applications.api;

  return class SolarLineConsole extends ApplicationV2 {
    static DEFAULT_OPTIONS = {
      id: "darkstar-solar-line-console",
      classes: ["dsl-console"],
      tag: "section",
      window: { title: "DSL.Console.Title", icon: "fa-solid fa-sun", resizable: true },
      position: { width: 780, height: 740 }
    };

    constructor(...args) {
      super(...args);
      this._dirty = false;
      this._message = null;
    }

    async _renderHTML() {
      const div = document.createElement("div");
      div.className = "dsl-console-body";
      div.innerHTML = this._html();
      return div;
    }

    _replaceHTML(result, content) {
      content.replaceChildren(result);
    }

    _onRender() {
      // this.element persists across renders (and is recreated on reopen): listen once per element.
      if (this._listening === this.element) return;
      this._listening = this.element;
      const el = this.element;
      el.addEventListener("change", (ev) => this._change(ev));
      el.addEventListener("input", (ev) => {
        if (ev.target.closest(".dsl-form")) this._setDirty(true);
      });
      el.addEventListener("click", (ev) => this._click(ev));
    }

    /* ---------------------------------------------------------- HTML */
    _html() {
      const p = ctrl.privateSchedule() ?? normalizePrivate(null);
      const L = (k, d) => esc(t(`DSL.Console.${k}`, d));
      return `
<header class="dsl-c-top">
  <img src="modules/${MOD}/assets/emblem.svg" alt="" width="40" height="40" />
  <div class="dsl-c-status">${this._statusHTML()}</div>
</header>
<div class="dsl-c-cols">
<section class="dsl-panel dsl-panel-private">
  <h2>${L("PrivatePanel")}</h2>
  <fieldset class="dsl-gm-mode">
    <legend>${L("GmView")}</legend>
    <p class="dsl-note">${L("GmViewNote")}</p>
    ${this._radios("gm-mode", ctrl.gmMode())}
  </fieldset>
  <form class="dsl-form" autocomplete="off">
    <h3>${L("Schedule")}</h3>
    <p class="dsl-note">${L("ScheduleNote", { provider: time.provider.name })}</p>
    ${this._canonSwitchHTML()}
    <fieldset class="dsl-dates" ${this._canonOn() ? "disabled" : ""}>
    ${this._field("origin", p.origin)}
    ${this._field("windowStart", p.windowStart)}
    ${this._field("windowEnd", p.windowEnd)}
    ${this._field("impact", p.impact)}
    <fieldset class="dsl-ejection">
      <legend>${L("Ejection")}</legend>
      <label class="dsl-check"><input type="radio" name="ejectionMode" value="instant" ${p.ejectionMode !== "duration" ? "checked" : ""} /> ${L("EjectionInstant")}</label>
      <label class="dsl-check"><input type="radio" name="ejectionMode" value="duration" ${p.ejectionMode === "duration" ? "checked" : ""} /> ${L("EjectionDuration")}</label>
      ${this._field("ejection", p.ejection)}
      ${this._durationField(p.ejectionDuration)}
    </fieldset>
    </fieldset>
    <label class="dsl-check"><input type="checkbox" name="originDisclosable" ${p.originDisclosable ? "checked" : ""} /> ${L("OriginDisclosable")}</label>
    <label class="dsl-check"><input type="checkbox" name="showMilestones" ${p.showMilestones ? "checked" : ""} /> ${L("ShowMilestones")}</label>

    <div class="dsl-form-errors" role="alert"></div>
    <div class="dsl-row">
      <button type="button" class="dsl-save"><i class="fa-solid fa-floppy-disk"></i> ${L("Save")}</button>
      <span class="dsl-dirty" ${this._dirty ? "" : "hidden"}>${L("Unsaved")}</span>
    </div>
  </form>
  <details class="dsl-canon" open>
    <summary>${L("Canon")}</summary>
    <div class="dsl-canon-body">${this._canonHTML()}</div>
  </details>
</section>
<section class="dsl-panel dsl-panel-public">
  <h2>${L("PublishPanel")}</h2>
  <div class="dsl-published">${this._publishedHTML()}</div>
  <fieldset class="dsl-party-mode">
    <legend>${L("PartyView")}</legend>
    <p class="dsl-note">${L("PartyViewNote")}</p>
    ${this._radios("party-mode", ctrl.draft()?.state ?? ctrl.published()?.state ?? null)}
  </fieldset>
  <div class="dsl-preview">${this._previewHTML()}</div>
  <div class="dsl-row dsl-publish">
    <button type="button" class="dsl-apply"><i class="fa-solid fa-tower-broadcast"></i> ${L("Apply")}</button>
    <button type="button" class="dsl-cancel"><i class="fa-solid fa-xmark"></i> ${L("Cancel")}</button>
  </div>
  <div class="dsl-msg" role="status">${this._message ? esc(this._message) : ""}</div>
  <h3>${L("Visibility")}</h3>
  ${this._visibilityHTML()}
  <details class="dsl-dsc-console">
    <summary>${L("DscSummary")}</summary>
    ${this._dscHTML(p)}
  </details>
  <details class="dsl-audit">
    <summary>${L("Audit")}</summary>
    <p class="dsl-note">${L("AuditNote")}</p>
    <pre>game.modules.get("${MOD}").api.audit("${esc(p.canary ?? t("DSL.Console.AuditSaveFirst"))}")</pre>
    <p class="dsl-note">${L("AuditExpected")}</p>
  </details>
</section>
</div>`;
    }

    _statusHTML() {
      const d = time.diagnostic ?? {};
      const now = time.now();
      const core = time.provider.coreReading?.(now);
      const L = (k, x) => esc(t(`DSL.Console.${k}`, x));
      const external = d.external && d.provider !== "sc-reborn" && d.provider !== "sc-original" ? ` · ${L("Detected", { name: d.external })}` : "";
      return `<p><strong>${L("WorldInstant")}:</strong> ${esc(time.format(now))}${core ? ` <span class="dsl-note">(${L("CoreReading", { text: core })})</span>` : ""}</p>
<p><strong>${L("Provider")}:</strong> ${esc(d.name ?? time.provider.name)}${external} · <strong>${L("Sync")}:</strong> ${esc(t(`DSL.Time.Sync.${d.sync ?? "notApplicable"}`))}${
        d.converter ? ` · ${L("Converter")}: ${esc(t(`DSL.Time.Converter.${d.converter}`))}` : ""
      }</p>
${d.note ? `<p class="dsl-diag">${esc(d.note)}</p>` : ""}${d.instruction ? `<p class="dsl-diag">${esc(d.instruction)}</p>` : ""}`;
    }

    _radios(name, current) {
      return `<div class="dsl-radios">${STATES.map(
        (s) => `<label><input type="radio" name="${name}" value="${s}" ${current === s ? "checked" : ""} /> ${esc(stateName(s))}</label>`
      ).join("")}</div>`;
    }

    _field(field, value) {
      const L = (k) => esc(t(`DSL.Console.${k}`));
      const label = esc(fieldLabel(field));
      const prov = time.provider;
      const echo = `<span class="dsl-echo">${finite(value) ? esc(time.format(value)) : L("Empty")}</span>`;
      const buttons = `<button type="button" class="dsl-now" data-field="${field}">${L("Now")}</button><button type="button" class="dsl-clear" data-field="${field}">${L("Clear")}</button>`;
      if (prov.id === "hours") {
        const h = finite(value) ? Math.round((value / 3600) * 1000) / 1000 : "";
        return `<div class="dsl-field"><span class="dsl-lbl">${label}</span>
<label>${L("WorldHours")} <input type="number" step="0.001" name="${field}-hours" value="${h}" /></label>${buttons}${echo}</div>`;
      }
      let c = null;
      if (finite(value)) {
        try {
          c = prov.components(value);
        } catch {
          c = null;
        }
      }
      let yearForMonths = c?.year;
      if (!finite(yearForMonths)) {
        try {
          yearForMonths = prov.components(time.now()).year;
        } catch {
          yearForMonths = 0;
        }
      }
      const options = [`<option value="">—</option>`]
        .concat(prov.months(yearForMonths).map((m, i) => `<option value="${i + 1}" ${c?.month === i + 1 ? "selected" : ""}>${esc(m.name)}</option>`))
        .join("");
      const v = (x) => (x === undefined || x === null ? "" : x);
      return `<div class="dsl-field"><span class="dsl-lbl">${label}</span>
<label>${L("Day")} <input type="number" min="1" name="${field}-day" value="${v(c?.day)}" /></label>
<label>${L("Month")} <select name="${field}-month">${options}</select></label>
<label>${L("Year")} <input type="number" name="${field}-year" value="${v(c?.year)}" /></label>
<label>${L("Hour")} <input type="number" min="0" name="${field}-hour" value="${v(c?.hour)}" /></label>
<label>${L("Minute")} <input type="number" min="0" name="${field}-minute" value="${v(c?.minute)}" /></label>
${buttons}${echo}</div>`;
    }

    _durationField(sec) {
      const L = (k, d) => esc(t(`DSL.Console.${k}`, d));
      const s = time.scale;
      const label = esc(fieldLabel("ejectionDuration"));
      if (s.secDay) {
        const days = finite(sec) ? Math.floor(sec / s.secDay) : "";
        const hours = finite(sec) ? Math.round(((sec - days * s.secDay) / s.secHour) * 1000) / 1000 : "";
        return `<div class="dsl-field"><span class="dsl-lbl">${label}</span>
<label>${L("Days")} <input type="number" min="0" name="ejectionDuration-days" value="${days}" /></label>
<label>${L("Hours")} <input type="number" min="0" step="0.001" name="ejectionDuration-hours" value="${hours}" /></label>
<span class="dsl-echo">${L("DayLength", { s: s.secDay })}</span></div>`;
      }
      const hours = finite(sec) ? Math.round((sec / 3600) * 1000) / 1000 : "";
      return `<div class="dsl-field"><span class="dsl-lbl">${label}</span>
<label>${L("Hours3600")} <input type="number" min="0" step="0.001" name="ejectionDuration-hours" value="${hours}" /></label></div>`;
    }

    _canonOn() {
      return ctrl.storedSchedule()?.useCanon !== false;
    }

    _canonSwitchHTML() {
      const L = (k, d) => esc(t(`DSL.Console.${k}`, d));
      const stored = ctrl.storedSchedule() ?? normalizePrivate(null);
      const st = ctrl.canonStatus();
      const on = stored.useCanon !== false;
      let status = "";
      if (on && st?.ok && st.gregorian) status = `<p class="dsl-note">${L("CanonCalendarOk")}</p>`;
      else if (on && st?.ok) status = `<p class="dsl-note">${L("CanonAnchored", { reason: st.reason })}</p>`;
      else if (on) status = `<p class="dsl-diag">${L("CanonCalendarNo", { reason: st?.reason ?? "—" })}</p>`;
      const anchor = on && !st?.gregorian ? this._field("canonAnchor", stored.canonAnchor) : "";
      return `<label class="dsl-check"><input type="checkbox" name="useCanon" ${on ? "checked" : ""} /> <strong>${L("UseCanon")}</strong></label>${status}${anchor}`;
    }

    _canonHTML() {
      const L = (k, d) => esc(t(`DSL.Console.${k}`, d));
      const ph = canonPhysics();
      const facts = L("CanonFacts", {
        launch: formatGregorian(CANON.launch).slice(0, 16),
        impact: formatGregorian(CANON.impact).slice(0, 16),
        ejection: formatGregorian(CANON.ejection).slice(0, 16),
        ly: CANON.distanceLy,
        beta: ph.beta.toFixed(5),
        gamma: ph.gamma.toFixed(2),
        days: ph.travelDays.toFixed(2),
        tau: ph.properYears.toFixed(2)
      });
      const p = ctrl.privateSchedule() ?? normalizePrivate(null);
      let table;
      if (finite(p.impact)) {
        const now = time.now();
        const rows = canonEvents()
          .map((e) => {
            const at = p.impact + e.rel;
            const rel = e.rel < 0 ? `−${formatDuration(-e.rel, time.scale)}` : e.rel > 0 ? `+${formatDuration(e.rel, time.scale)}` : "0";
            return `<tr class="${at <= now ? "dsl-passed" : ""}"><td>${esc(t(`DSL.Milestone.${e.id}`))}</td><td>${esc(time.format(at))}</td><td>${esc(rel)}</td></tr>`;
          })
          .join("");
        table = `<p class="dsl-note">${L("CanonTable")}</p><table class="dsl-milestones"><thead><tr><th>${L("MilestoneCol")}</th><th>${L("WorldDateCol")}</th><th>${L("RelImpactCol")}</th></tr></thead><tbody>${rows}</tbody></table>`;
      } else table = `<p class="dsl-note">${L("CanonNoImpact")}</p>`;
      return `<p class="dsl-note">${facts}</p>${table}`;
    }

    _publishedHTML() {
      const pub = ctrl.published();
      if (!pub) return `<p>${esc(t("DSL.Console.PublishedNothing"))}</p>`;
      return `<p>${esc(t("DSL.Console.Published", { state: stateName(pub.state), rev: pub.rev, date: time.format(pub.publishedAt) }))}</p>`;
    }

    _previewHTML() {
      const now = time.now();
      const r = ctrl.preview(now);
      const hasDraft = !!ctrl.draft();
      if (!r || !r.state) return `<p class="dsl-note">${esc(t("DSL.Console.PreviewChoose"))}</p>`;
      let body;
      if (hasDraft && !r.ok) {
        body = `<ul class="dsl-errors">${r.errors.map((e) => `<li><strong>${esc(e.label)}:</strong> ${esc(e.message)}</li>`).join("")}</ul>`;
      } else {
        const proj = hasDraft ? r.projection : ctrl.published();
        body = `<div class="dsl-preview-stage">${renderStrip(buildModel(proj, now, time.fmt()), { id: "dsl-preview", open: true, still: game.settings.get(MOD, "animations") === false })}</div>`;
      }
      const dirty = this._dirty ? `<p class="dsl-diag">${esc(t("DSL.Console.PreviewUnsaved"))}</p>` : "";
      return `<p class="dsl-preview-title">${esc(t(hasDraft ? "DSL.Console.PreviewDraft" : "DSL.Console.PreviewPublished"))}</p>${dirty}${body}`;
    }

    _visibilityHTML() {
      const scene = globalThis.canvas?.scene ?? game.scenes?.viewed;
      const L = (k, d) => esc(t(`DSL.Console.${k}`, d));
      return `<label class="dsl-check"><input type="checkbox" name="hudVisible" ${game.settings.get(MOD, "hudVisible") ? "checked" : ""} /> ${L("VisibleWorld")}</label>
${scene ? `<label class="dsl-check"><input type="checkbox" name="hideScene" ${scene.getFlag(MOD, "hidden") === true ? "checked" : ""} /> ${L("HideScene", { name: scene.name })}</label>` : ""}
<p class="dsl-note">${L("VisibilityNote")}</p>`;
    }

    _signalsHTML() {
      const pub = ctrl.dscPublic();
      return pub.signals.length
        ? `<ul class="dsl-signals">${pub.signals.map((s) => `<li>${esc(s.text)} <button type="button" class="dsl-withdraw" data-signal="${esc(s.id)}">${esc(t("DSL.Console.DscWithdraw"))}</button></li>`).join("")}</ul>`
        : `<p class="dsl-note dsl-signals">${esc(t("DSL.Console.DscNoSignals"))}</p>`;
    }

    _dscHTML(p) {
      const L = (k) => esc(t(`DSL.Console.${k}`));
      const pub = ctrl.dscPublic();
      const dims = DSC_DIMENSIONS.map((k) => {
        const d = p.dsc[k];
        const opts = DSC_STATES.map((v) => `<option value="${v}" ${d.state === v ? "selected" : ""}>${esc(t(`DSL.Dsc.${v}`))}</option>`).join("");
        return `<div class="dsl-dsc-dim"><span class="dsl-lbl">${esc(t(`DSL.Dsc.${k}`))}</span><select name="dsc-${k}-state">${opts}</select>
<input type="text" maxlength="280" name="dsc-${k}-note" placeholder="${L("DscNotePlaceholder")}" value="${esc(d.note)}" /></div>`;
      }).join("");
      return `<label class="dsl-check"><input type="checkbox" name="dscEnabled" ${pub.enabled ? "checked" : ""} /> ${L("DscEnable")}</label>
<p class="dsl-note">${L("DscNote")}</p>
${dims}
<div class="dsl-row"><button type="button" class="dsl-dsc-save">${L("DscSave")}</button></div>
<h4>${L("DscSignals")}</h4>
<div class="dsl-signals-box">${this._signalsHTML()}</div>
<div class="dsl-row"><input type="text" maxlength="200" name="newSignal" placeholder="${L("DscPlaceholder")}" />
<button type="button" class="dsl-dsc-publish">${L("DscPublish")}</button></div>
<p class="dsl-note">${L("DscWithdrawNote")}</p>`;
    }

    /* ---------------------------------------------------------- events */
    _setDirty(v) {
      this._dirty = v;
      const s = this.element?.querySelector(".dsl-dirty");
      if (s) s.hidden = !v;
      this.refreshLive();
    }

    async _change(ev) {
      const el = ev.target;
      if (el.name === "gm-mode") {
        await ctrl.setGmMode(el.value);
        onChange();
      } else if (el.name === "party-mode") {
        ctrl.setDraft(el.value);
        this._message = null;
        this.refreshLive();
      } else if (el.name === "hudVisible") await game.settings.set(MOD, "hudVisible", el.checked);
      else if (el.name === "hideScene") {
        const scene = globalThis.canvas?.scene ?? game.scenes?.viewed;
        if (scene) await scene.setFlag(MOD, "hidden", el.checked);
      } else if (el.name === "dscEnabled") await ctrl.setDscEnabled(el.checked);
      else if (el.name === "useCanon") {
        if (this._dirty) {
          el.checked = !el.checked;
          this._message = t("DSL.Console.SaveFirst");
          return this.refreshLive();
        }
        await ctrl.savePrivate({ useCanon: el.checked });
        this._message = t(el.checked ? "DSL.Console.CanonOn" : "DSL.Console.CanonOff");
        this.render();
        onChange();
      } else if (el.closest(".dsl-form")) this._setDirty(true);
    }

    async _click(ev) {
      const b = ev.target.closest("button");
      if (!b) return;
      const has = (c) => b.classList.contains(c);
      if (has("dsl-save")) return this._save();
      if (has("dsl-apply")) return this._apply();
      if (has("dsl-cancel")) {
        ctrl.cancelDraft();
        this._message = t("DSL.Console.Discarded");
        return this.render();
      }
      if (has("dsl-now")) return this._fillNow(b.dataset.field);
      if (has("dsl-clear")) return this._clear(b.dataset.field);
      if (has("dsl-dsc-save")) return this._saveDsc();
      if (has("dsl-dsc-publish")) {
        const input = this.element.querySelector("[name=newSignal]");
        if (await ctrl.publishSignal(input.value)) input.value = "";
        return;
      }
      if (has("dsl-withdraw")) return ctrl.withdrawSignal(b.dataset.signal);
    }

    _fillNow(field) {
      const f = this.element.querySelector(".dsl-form");
      const now = time.now();
      if (time.provider.id === "hours") f.querySelector(`[name="${field}-hours"]`).value = Math.round((now / 3600) * 1000) / 1000;
      else {
        const c = time.provider.components(now);
        for (const k of ["day", "month", "year", "hour", "minute"]) f.querySelector(`[name="${field}-${k}"]`).value = String(c[k]);
      }
      this._setDirty(true);
    }

    _clear(field) {
      this.element.querySelectorAll(`.dsl-form [name^="${field}-"]`).forEach((i) => (i.value = ""));
      this._setDirty(true);
    }

    _readField(f, field) {
      const val = (n) => f.querySelector(`[name="${field}-${n}"]`)?.value?.trim() ?? "";
      if (time.provider.id === "hours") {
        const h = val("hours");
        return h === "" ? { ok: true, t: null } : time.provider.toInstant({ hours: Number(h) });
      }
      const parts = ["day", "month", "year", "hour", "minute"].map(val);
      if (parts.every((x) => x === "")) return { ok: true, t: null };
      if (parts.slice(0, 3).some((x) => x === "")) return { ok: false, error: t("DSL.Error.FillDate") };
      const [day, month, year, hour, minute] = parts.map((x) => (x === "" ? 0 : Number(x)));
      return time.provider.toInstant({ year, month, day, hour, minute });
    }

    async _save() {
      const f = this.element.querySelector(".dsl-form");
      const errors = [];
      const next = {};
      next.useCanon = f.querySelector("[name=useCanon]")?.checked !== false;
      if (f.querySelector('[name^="canonAnchor-"]')) {
        const r = this._readField(f, "canonAnchor");
        if (!r.ok) errors.push(`${fieldLabel("canonAnchor")}: ${r.error}`);
        else next.canonAnchor = r.t;
      }
      // In canon mode the date fields are read-only canon values: keep the stored manual ones.
      for (const c of next.useCanon ? [] : DATE_FIELDS) {
        const r = this._readField(f, c);
        if (!r.ok) errors.push(`${fieldLabel(c)}: ${r.error}`);
        else next[c] = r.t;
      }
      next.originDisclosable = f.querySelector("[name=originDisclosable]").checked;
      next.showMilestones = f.querySelector("[name=showMilestones]").checked;
      next.ejectionMode = f.querySelector("[name=ejectionMode]:checked")?.value === "duration" ? "duration" : "instant";
      const s = time.scale;
      const dRaw = f.querySelector("[name=ejectionDuration-days]")?.value?.trim() ?? "";
      const hRaw = f.querySelector("[name=ejectionDuration-hours]")?.value?.trim() ?? "";
      if (next.useCanon) delete next.ejectionMode;
      else if (dRaw === "" && hRaw === "") next.ejectionDuration = null;
      else {
        const sec = Number(dRaw || 0) * (s.secDay ?? 0) + Number(hRaw || 0) * (s.secDay ? s.secHour : 3600);
        if (!finite(sec) || sec <= 0) errors.push(`${fieldLabel("ejectionDuration")}: ${t("DSL.Error.Positive")}`);
        else next.ejectionDuration = Math.round(sec);
      }
      const box = f.querySelector(".dsl-form-errors");
      if (errors.length) {
        box.innerHTML = `<ul class="dsl-errors">${errors.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`;
        return;
      }
      await ctrl.savePrivate(next);
      this._dirty = false;
      this._message = t("DSL.Console.Saved");
      this.render();
      onChange();
    }

    async _saveDsc() {
      const el = this.element;
      const dsc = {};
      for (const k of DSC_DIMENSIONS) dsc[k] = { state: el.querySelector(`[name=dsc-${k}-state]`).value, note: el.querySelector(`[name=dsc-${k}-note]`).value.trim() };
      await ctrl.savePrivate({ dsc });
      this._message = t("DSL.Console.DscSaved");
      this.refreshLive();
      onChange();
    }

    async _apply() {
      if (this._dirty) {
        this._message = t("DSL.Console.SaveFirst");
        return this.refreshLive();
      }
      const r = await ctrl.applyToParty(time.now());
      if (!r.ok) {
        this._message = t("DSL.Console.Blocked", { errors: r.errors.map((e) => `${e.label}: ${e.message}`).join(" | ") });
        return this.refreshLive();
      }
      this._message = t("DSL.Console.AppliedOk", { state: stateName(r.projection.state), rev: r.projection.rev });
      this.render();
    }

    /** Updates live parts without losing what is being typed in the form. */
    refreshLive() {
      const el = this.element;
      if (!el) return;
      const set = (sel, html) => {
        const n = el.querySelector(sel);
        if (n) n.innerHTML = html;
      };
      set(".dsl-c-status", this._statusHTML());
      set(".dsl-published", this._publishedHTML());
      set(".dsl-preview", this._previewHTML());
      set(".dsl-msg", this._message ? esc(this._message) : "");
      set(".dsl-signals-box", this._signalsHTML());
      set(".dsl-canon-body", this._canonHTML());
      const chk = el.querySelector("[name=dscEnabled]");
      if (chk) chk.checked = ctrl.dscPublic().enabled;
    }
  };
}
