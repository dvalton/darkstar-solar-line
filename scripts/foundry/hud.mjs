/**
 * HUD: a single instance, centred on the usable map area (#ui-middle), below scene navigation.
 * Only the strip takes pointer events; the root is transparent to the canvas.
 * Renders from the GM private view (on the GM client) or the public projection (players).
 */
import { buildModel, stateName } from "../core/model.mjs";
import { renderStrip } from "../core/render.mjs";
import { t } from "../core/i18n.mjs";
import { MOD, visibleToParty } from "./storage.mjs";
import { patchHTML } from "./patch.mjs";

const ROOT_ID = "darkstar-solar-line-hud";
const MAP = "darkstar-system-map";

/**
 * The field-kit menu: this module's boards, the Campaign Setting's tools and the System Map (Astrogation), each only
 * when it can open. `modules` is game.modules.
 */
export function fieldKit(modules, { crisis = false, freeman = false } = {}) {
  const on = (id) => { const m = modules?.get?.(id); return m?.active ? m.api ?? null : null; };
  const api = on("darkstar-campaign-setting"), map = on(MAP);
  const item = (id) => ({ id, name: t(`DSL.Menu.${id}`), sub: t(`DSL.Menu.${id}Sub`) });
  const out = [];
  if (api?.contacts) out.push(item("contacts"));
  if (map?.open) out.push(item("astrogation"));
  if (crisis) out.push(item("crisis"));
  if (api?.lightLag) out.push(item("lightlag"));
  if (api?.retrieval) out.push(item("retrieval"));
  if (freeman) out.push({ ...item("freeman"), sub: "" });
  if (api?.contacts?.openNet) out.push(item("net"));
  return out;
}

export class SolarLineHud {
  constructor({ ctrl, time, openConsole, openCrisis, openFreeman }) {
    this.menuOpen = false;
    this.ctrl = ctrl;
    this.time = time;
    this.openConsole = openConsole;
    this.openCrisis = openCrisis;
    this.openFreeman = openFreeman;
    this.open = false;
    this._queued = false;
    this._lastHTML = null;
  }

  mount() {
    if (this._mounted) return this.schedule();
    this._mounted = true;
    let root = document.getElementById(ROOT_ID);
    if (!root) {
      root = document.createElement("div");
      root.id = ROOT_ID;
      root.className = "dsl-root";
      document.body.appendChild(root);
    }
    this.root = root;
    root.addEventListener("click", (ev) => this._click(ev));
    root.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && (this.open || this.menuOpen)) {
        if (this.menuOpen) this.menuOpen = false;
        else this.open = false;
        this.schedule();
        ev.stopPropagation();
      }
    });
    window.addEventListener("resize", () => this.position());
    document.addEventListener("pointerdown", (ev) => {
      if (this.menuOpen && !this.root.contains(ev.target)) {
        this.menuOpen = false;
        this.schedule();
      }
    }, true);
    if (typeof ResizeObserver === "function") {
      const obs = new ResizeObserver(() => this.position());
      for (const sel of ["#ui-middle", "#ui-right", "#sidebar", "#scene-navigation", "#navigation"]) {
        const el = document.querySelector(sel);
        if (el) obs.observe(el);
      }
    }
    this.schedule();
  }

  /** Coalesces several causes (core hook + calendar hook) into a single render. */
  schedule() {
    if (this._queued) return;
    this._queued = true;
    const run = () => {
      this._queued = false;
      try {
        this.render();
      } catch (err) {
        console.error("Darkstar: Solar Line | HUD render failed", err);
      }
    };
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(run);
    else setTimeout(run, 0);
  }

  _view(now) {
    if (game.user.isGM) return this.ctrl.gmView(now);
    if (!visibleToParty()) return null;
    return this.ctrl.published();
  }

  render() {
    if (!this.root) return;
    const now = this.time.now();
    const model = buildModel(this._view(now), now, this.time.fmt());
    const isGM = !!game.user.isGM;
    // Each section's button appears once its dashboard exists (a content pack was imported).
    const crisis = !!this.ctrl.crisisPublished() || this.ctrl.dscPublic().signals.length > 0;
    const freeman = !!this.ctrl.freemanPublished();
    const badges = [];
    if (isGM) {
      const pub = this.ctrl.published();
      badges.push(pub ? t("DSL.Hud.GmBadge", { state: stateName(pub.state) }) : t("DSL.Hud.GmBadgeNothing"));
      if (!visibleToParty()) badges.push(t("DSL.Hud.HiddenBadge"));
    }
    const tools = this.kit({ crisis, freeman });
    if (!tools.length) this.menuOpen = false;
    const html = renderStrip(model, {
      tools,
      menuOpen: this.menuOpen,
      id: "dsl-hud",
      open: this.open,
      collapsed: game.settings.get(MOD, "collapsed"),
      still: game.settings.get(MOD, "motion") === "off",
      isGM,
      badges,
      crisis,
      freeman
    });
    if (html !== this._lastHTML) {
      // Patch in place: keeps nodes (and their running animations and focus) across clock ticks.
      patchHTML(this.root, html);
      this._lastHTML = html;
    }
    const motion = game.settings.get(MOD, "motion");
    this.root.classList.toggle("dsl-force-motion", motion === "on");
    this.root.hidden = !html;
    this.position();
  }

  /** The tools in the field-kit menu: this module's boards and the Campaign Setting's tools, when active. */
  kit({ crisis, freeman }) {
    return fieldKit(game.modules, { crisis, freeman });
  }

  runTool(id) {
    const api = game.modules?.get?.("darkstar-campaign-setting")?.api;
    const map = game.modules?.get?.(MAP)?.api;
    const run = {
      contacts: () => api?.contacts?.open(),
      astrogation: () => map?.open(),
      net: () => api?.contacts?.openNet(),
      crisis: () => this.openCrisis?.(),
      freeman: () => this.openFreeman?.(),
      lightlag: () => api?.lightLag?.(),
      retrieval: () => api?.retrieval?.()
    }[id];
    try {
      run?.();
    } catch (err) {
      console.error(`Darkstar: Solar Line | could not open ${id}`, err);
    }
  }

  _click(ev) {
    const b = ev.target.closest("button");
    if (!b || !this.root.contains(b)) return;
    const has = (c) => b.classList.contains(c);
    if (has("dsl-menu-btn")) {
      this.menuOpen = !this.menuOpen;
      this.schedule();
      return;
    }
    if (has("dsl-menu-item")) {
      this.menuOpen = false;
      this.schedule();
      this.runTool(b.dataset.tool);
      return;
    }
    if (has("dsl-read")) {
      this.open = !this.open;
      this.schedule();
    } else if (has("dsl-collapse")) game.settings.set(MOD, "collapsed", true);
    else if (has("dsl-expand")) game.settings.set(MOD, "collapsed", false);
    else if (has("dsl-crisis-btn")) this.openCrisis?.();
    else if (has("dsl-freeman-btn")) this.openFreeman?.();
    else if (has("dsl-console-btn")) this.openConsole?.();
  }

  position() {
    if (!this.root) return;
    const middle = document.getElementById("ui-middle") ?? document.getElementById("board");
    let left = 0;
    let width = window.innerWidth;
    let top = 0;
    if (middle) {
      const r = middle.getBoundingClientRect();
      if (r.width > 0) {
        left = r.left;
        width = r.width;
        top = r.top;
      }
    } else {
      const sb = document.getElementById("sidebar");
      if (sb) width = sb.getBoundingClientRect().left;
    }
    const stripWidth = Math.min(760, Math.max(240, width - 24));
    const stripLeft = left + width / 2 - stripWidth / 2;
    // Since v13 the core scene navigation is a vertical list on the left. Only step below a
    // navigation element that is a short horizontal bar actually crossing the strip's columns;
    // never follow a tall vertical list down the screen.
    const nav = document.getElementById("scene-navigation") ?? document.getElementById("navigation");
    if (nav) {
      const rn = nav.getBoundingClientRect();
      const overlapsColumns = rn.right > stripLeft && rn.left < stripLeft + stripWidth;
      const isBar = rn.height > 0 && rn.height <= 80 && rn.width > rn.height;
      if (overlapsColumns && isBar && rn.top < top + 120) top = Math.max(top, rn.bottom);
    }
    const offset = Number(game.settings.get(MOD, "offset")) || 0;
    const viewportH = window.innerHeight || document.documentElement.clientHeight || 800;
    const maxTop = Math.max(0, viewportH - 140); // always keep the strip on screen
    this.root.style.left = `${Math.round(left + width / 2)}px`;
    this.root.style.top = `${Math.round(Math.min(maxTop, Math.max(0, top + offset)))}px`;
    this.root.style.setProperty("--dsl-max-width", `${Math.round(stripWidth)}px`);
  }
}
