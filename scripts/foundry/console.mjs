/**
 * GM-only console (ApplicationV2, no external templates).
 * Visual separation: the private panel ("GM view" + schedule) and the publishing panel
 * ("Party view" + preview + Apply/Cancel).
 */
import { STATES, finite, formatDuration } from "../core/math.mjs";
import { fieldLabel, normalizePrivate } from "../core/projection.mjs";
import { crisisGmView } from "../core/crisis.mjs";
import { buildModel, stateName } from "../core/model.mjs";
import { renderStrip, esc } from "../core/render.mjs";
import { CANON, canonPhysics, canonEvents, formatGregorian } from "../core/canon.mjs";
import { t } from "../core/i18n.mjs";
import { MOD } from "./storage.mjs";
import { patchHTML } from "./patch.mjs";


export function createConsoleClass({ ctrl, time, onChange }) {
  const { ApplicationV2 } = foundry.applications.api;

  return class SolarLineConsole extends ApplicationV2 {
    static DEFAULT_OPTIONS = {
      id: "darkstar-solar-line-console",
      classes: ["dsl-console"],
      tag: "section",
      window: { title: "DSL.Console.Title", icon: "fa-solid fa-sun", resizable: true },
      position: { width: 780, height: "auto" }
    };

    constructor(...args) {
      super(...args);
      this._dirty = false;
      this._message = null;
      this.tab = "solar";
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
<nav class="dsl-c-tabs" role="tablist">
  <button type="button" role="tab" class="dsl-c-tabbtn" data-pane="solar" aria-selected="${this.tab === "solar"}">${L("TabSolar")}</button>
  <button type="button" role="tab" class="dsl-c-tabbtn" data-pane="crisis" aria-selected="${this.tab === "crisis"}">${L("TabCrisis")}</button>
  <button type="button" role="tab" class="dsl-c-tabbtn" data-pane="freeman" aria-selected="${this.tab === "freeman"}">${L("TabFreeman")}</button>
</nav>
<div class="dsl-c-pane" data-pane="solar" ${this.tab === "solar" ? "" : "hidden"}>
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
    ${this._canonSummaryHTML()}
    <label class="dsl-check"><input type="checkbox" name="originDisclosable" ${p.originDisclosable ? "checked" : ""} /> ${L("OriginDisclosable")}</label>
    <label class="dsl-check"><input type="checkbox" name="showMilestones" ${p.showMilestones ? "checked" : ""} /> ${L("ShowMilestones")}</label>
    <div class="dsl-form-errors" role="alert"></div>
  </form>
  <details class="dsl-canon">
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
  <details class="dsl-audit">
    <summary>${L("Audit")}</summary>
    <p class="dsl-note">${L("AuditNote")}</p>
    <pre>game.modules.get("${MOD}").api.audit("${esc(p.canary ?? t("DSL.Console.AuditSaveFirst"))}")</pre>
    <p class="dsl-note">${L("AuditExpected")}</p>
  </details>
</section>
</div>
</div>
<div class="dsl-c-pane" data-pane="crisis" ${this.tab === "crisis" ? "" : "hidden"}><div class="dsl-crisis-body">${this._crisisHTML()}</div></div>
<div class="dsl-c-pane" data-pane="freeman" ${this.tab === "freeman" ? "" : "hidden"}><div class="dsl-freeman-body">${this._freemanHTML()}</div></div>`;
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

    /** Fixed canon schedule in the world calendar; an anchor field only for non-Gregorian calendars. */
    _canonSummaryHTML() {
      const L = (k, d) => esc(t(`DSL.Console.${k}`, d));
      const stored = ctrl.storedSchedule() ?? normalizePrivate(null);
      const st = ctrl.canonStatus();
      const p = ctrl.privateSchedule() ?? normalizePrivate(null);
      let status;
      if (st?.ok && st.gregorian) status = `<p class="dsl-note">${L("CanonCalendarOk")}</p>`;
      else if (st?.ok) status = `<p class="dsl-note">${L("CanonAnchored", { reason: st.reason })}</p>`;
      else status = `<p class="dsl-diag">${L("CanonCalendarNo", { reason: st?.reason ?? "—" })}</p>`;
      const rows = st?.ok
        ? [
            ["origin", p.origin],
            ["windowStart", p.windowStart],
            ["windowEnd", p.windowEnd],
            ["impact", p.impact],
            ["ejection", p.ejection]
          ]
            .map(([k, v]) => `<tr><td>${esc(fieldLabel(k))}</td><td>${esc(time.format(v))}</td></tr>`)
            .join("")
        : "";
      const anchor = !st?.gregorian
        ? `${this._field("canonAnchor", stored.canonAnchor)}<div class="dsl-row"><button type="button" class="dsl-save"><i class="fa-solid fa-floppy-disk"></i> ${L("SaveAnchor")}</button><span class="dsl-dirty" ${this._dirty ? "" : "hidden"}>${L("Unsaved")}</span></div>`
        : "";
      return `${status}${rows ? `<table class="dsl-milestones dsl-fixed">${rows}</table>` : ""}${anchor}`;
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
      const canonOk = ctrl.canonStatus()?.ok === true;
      if (hasDraft && !r.ok && !canonOk) {
        body = `<p class="dsl-diag">${esc(t("DSL.Console.CanonNotPlaced"))}</p>`;
      } else if (hasDraft && !r.ok) {
        body = `<ul class="dsl-errors">${r.errors.map((e) => `<li><strong>${esc(e.label)}:</strong> ${esc(e.message)}</li>`).join("")}</ul>`;
      } else {
        const proj = hasDraft ? r.projection : ctrl.published();
        body = `<div class="dsl-preview-stage">${renderStrip(buildModel(proj, now, time.fmt()), { id: "dsl-preview", open: true, still: game.settings.get(MOD, "motion") === "off" })}</div>`;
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

    _packStatusHTML(pack) {
      const L = (k, d) => esc(t(`DSL.Console.${k}`, d));
      const status = pack
        ? `<p class="dsl-note">${L("PackLoaded", { title: pack.title || pack.id, metrics: pack.crisis.metrics.length, consequences: pack.crisis.consequences.length, keys: pack.freeman.keys.length, crumbs: pack.freeman.crumbs.length })}</p>`
        : `<p class="dsl-diag">${L("PackNone")}</p>`;
      return `${status}<div class="dsl-row"><label class="dsl-file"><i class="fa-solid fa-file-import"></i> ${L("PackImport")} <input type="file" name="pack-file" accept=".json,application/json" /></label>${pack ? `<button type="button" class="dsl-pack-remove">${L("PackRemove")}</button>` : ""}</div>`;
    }

    _msgHTML() {
      return this._message ? `<div class="dsl-msg" role="status">${esc(this._message)}</div>` : "";
    }

    _crisisHTML() {
      const L = (k, d) => esc(t(`DSL.Console.${k}`, d));
      const pack = ctrl.pack();
      if (!pack) return `${this._packStatusHTML(null)}${this._msgHTML()}<h3>${L("ReportsHead")}</h3>${this._reportsHTML()}`;
      const view = crisisGmView(pack, ctrl.crisisState());
      const pub = ctrl.crisisPublished();
      const pubM = (id) => pub?.metrics?.find((x) => x.id === id);
      const pubC = (id) => pub?.consequences?.find((x) => x.id === id);
      const unit = (u) => esc(u === "%" ? "%" : u);
      const metrics = view.metrics
        .map((m) => {
          const pm = pubM(m.id);
          return `<tr><td><strong>${esc(m.name)}</strong><br/><span class="dsl-note">${esc(m.description)}</span></td><td class="dsl-nowrap"><input type="number" name="metric:${esc(m.id)}" value="${m.value}" min="${m.min}" max="${m.max}" step="${m.step}" /> ${unit(m.unit)}</td><td><span class="dsl-pill dsl-pill--${m.band.index}">${esc(m.band.name)}</span></td><td>${pm ? `${pm.value} · ${esc(pm.band)}` : "—"}</td></tr>`;
        })
        .join("");
      const cons = view.consequences
        .map((c) => {
          const pc = pubC(c.id);
          return `<tr><td><strong>${esc(c.name)}</strong><br/><span class="dsl-note">${esc(c.system)}</span></td><td><span class="dsl-pill dsl-pill--${c.level}">${esc(c.state)}</span></td><td><input type="checkbox" name="creveal:${esc(c.id)}" ${c.revealed ? "checked" : ""} /></td><td>${pc ? `${esc(pc.state)}${pc.revealed ? "" : ` · ${esc(t("DSL.Board.Unknown"))}`}` : "—"}</td></tr>`;
        })
        .join("");
      const pending = ctrl.crisisPending();
      return `${this._packStatusHTML(pack)}
<h3>${L("MetricsHead")}</h3>
<table class="dsl-ctable"><thead><tr><th>${L("MetricCol")}</th><th>${L("ValueCol")}</th><th>${L("BandCol")}</th><th>${L("PartyCol")}</th></tr></thead><tbody>${metrics}</tbody></table>
<h3>${L("ConsequencesHead")}</h3>
<table class="dsl-ctable"><thead><tr><th>${L("MetricCol")}</th><th>${L("StateCol")}</th><th>${L("RevealCol")}</th><th>${L("PartyCol")}</th></tr></thead><tbody>${cons}</tbody></table>
<p class="${pending.length ? "dsl-diag" : "dsl-note"}">${pending.length ? L("Pending", { list: pending.join("; ") }) : L("NoPending")}</p>
<div class="dsl-row dsl-publish"><button type="button" class="dsl-apply dsl-publish-crisis"><i class="fa-solid fa-tower-broadcast"></i> ${L("PublishCrisis")}</button></div>
${this._msgHTML()}
<h3>${L("ReportsHead")}</h3>${this._reportsHTML()}`;
    }

    _reportsHTML() {
      const L = (k) => esc(t(`DSL.Console.${k}`));
      return `<div class="dsl-signals-box">${this._signalsHTML()}</div>
<div class="dsl-row"><input type="text" maxlength="200" name="newSignal" placeholder="${L("DscPlaceholder")}" />
<button type="button" class="dsl-dsc-publish">${L("DscPublish")}</button></div>
<p class="dsl-note">${L("DscWithdrawNote")}</p>`;
    }

    _freemanHTML() {
      const L = (k, d) => esc(t(`DSL.Console.${k}`, d));
      const pack = ctrl.pack();
      if (!pack) return `${this._packStatusHTML(null)}${this._msgHTML()}`;
      const st = ctrl.freemanState();
      const pub = ctrl.freemanPublished();
      let party = t("DSL.Console.FreemanPartyNothing");
      if (pub && !pub.unlocked) party = t("DSL.Console.FreemanPartyLocked");
      else if (pub) party = t("DSL.Console.FreemanPartyUnlocked", { k: pub.keys.filter((x) => x.revealed).length, c: pub.crumbs.filter((x) => x.revealed).length });
      const row = (x) => `<li class="dsl-fm-row"><label class="dsl-check"><input type="checkbox" name="freveal:${esc(x.id)}" ${st.reveal[x.id] ? "checked" : ""} /> <strong>${esc(x.name)}</strong></label> <span class="dsl-note">${esc(x.location)}</span><p>${esc(x.text)}</p>${x.gm ? `<p class="dsl-note">${L("GmNote")}: ${esc(x.gm)}</p>` : ""}</li>`;
      return `<label class="dsl-check"><input type="checkbox" name="funlock" ${st.unlocked ? "checked" : ""} /> <strong>${L("FreemanUnlock")}</strong></label>
<p class="dsl-note">${L("FreemanLockedNote", { teaser: pack.freeman.teaser })}</p>
<p class="dsl-note">${L("FreemanParty", { state: party })}</p>
<div class="dsl-row dsl-publish"><button type="button" class="dsl-apply dsl-publish-freeman"><i class="fa-solid fa-tower-broadcast"></i> ${L("PublishFreeman")}</button></div>
${this._msgHTML()}
<h3>${L("KeysHead")}</h3><ul class="dsl-fm-list">${pack.freeman.keys.map(row).join("")}</ul>
<h3>${L("CrumbsHead")}</h3><ul class="dsl-fm-list">${pack.freeman.crumbs.map(row).join("")}</ul>`;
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
      } else if (el.name === "originDisclosable" || el.name === "showMilestones") {
        await ctrl.savePrivate({ [el.name]: el.checked });
        this._message = t("DSL.Console.Saved");
        this.refreshLive();
        onChange();
      } else if (el.name?.startsWith("metric:")) {
        await ctrl.setMetric(el.name.slice(7), el.value);
        this._message = null;
        this.refreshLive();
      } else if (el.name?.startsWith("creveal:")) {
        await ctrl.setCrisisReveal(el.name.slice(8), el.checked);
        this.refreshLive();
      } else if (el.name === "funlock") {
        await ctrl.setFreemanUnlocked(el.checked);
        this.refreshLive();
      } else if (el.name?.startsWith("freveal:")) {
        await ctrl.setFreemanReveal(el.name.slice(8), el.checked);
        this.refreshLive();
      } else if (el.name === "pack-file") {
        const file = el.files?.[0];
        if (!file) return;
        let raw = null;
        try {
          raw = JSON.parse(await file.text());
        } catch (err) {
          this._message = t("DSL.Console.PackInvalid", { errors: String(err?.message ?? err) });
        }
        if (raw) {
          const r = await ctrl.importPack(raw);
          this._message = r.ok ? t("DSL.Console.PackOk") : t("DSL.Console.PackInvalid", { errors: r.errors.join(" ") });
        }
        el.value = "";
        this.refreshLive();
      } else if (el.closest(".dsl-form")) this._setDirty(true);
    }

    async _click(ev) {
      const b = ev.target.closest("button");
      if (!b) return;
      const has = (c) => b.classList.contains(c);
      if (has("dsl-c-tabbtn")) {
        this.tab = b.dataset.pane;
        this._message = null;
        this.element.querySelectorAll(".dsl-c-pane").forEach((x) => (x.hidden = x.dataset.pane !== this.tab));
        this.element.querySelectorAll(".dsl-c-tabbtn").forEach((x) => x.setAttribute("aria-selected", String(x.dataset.pane === this.tab)));
        return this.refreshLive();
      }
      if (has("dsl-publish-crisis")) {
        const r = await ctrl.publishCrisis(time.now());
        this._message = r.ok ? t("DSL.Console.PublishedCrisis", { rev: r.projection.rev }) : r.errors?.join(" ") ?? "";
        return this.refreshLive();
      }
      if (has("dsl-publish-freeman")) {
        const r = await ctrl.publishFreeman(time.now());
        this._message = r.ok ? t("DSL.Console.PublishedFreeman", { rev: r.projection.rev }) : r.errors?.join(" ") ?? "";
        return this.refreshLive();
      }
      if (has("dsl-pack-remove")) {
        await ctrl.removePack();
        this._message = t("DSL.Console.PackRemoved");
        return this.refreshLive();
      }
      if (has("dsl-save")) return this._save();
      if (has("dsl-apply")) return this._apply();
      if (has("dsl-cancel")) {
        ctrl.cancelDraft();
        this._message = t("DSL.Console.Discarded");
        return this.render();
      }
      if (has("dsl-now")) return this._fillNow(b.dataset.field);
      if (has("dsl-clear")) return this._clear(b.dataset.field);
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
      const box = f.querySelector(".dsl-form-errors");
      const r = this._readField(f, "canonAnchor");
      if (!r.ok) {
        box.innerHTML = `<ul class="dsl-errors"><li>${esc(`${fieldLabel("canonAnchor")}: ${r.error}`)}</li></ul>`;
        return;
      }
      await ctrl.savePrivate({ canonAnchor: r.t });
      this._dirty = false;
      this._message = t("DSL.Console.Saved");
      this.render();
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
      const prev = el.querySelector(".dsl-preview");
      if (prev) patchHTML(prev, this._previewHTML()); // keeps the preview's animations running
      set(".dsl-msg", this._message ? esc(this._message) : "");
      const cb = el.querySelector(".dsl-crisis-body");
      if (cb) patchHTML(cb, this._crisisHTML());
      const fb = el.querySelector(".dsl-freeman-body");
      if (fb) patchHTML(fb, this._freemanHTML());
      set(".dsl-canon-body", this._canonHTML());
    }
  };
}
