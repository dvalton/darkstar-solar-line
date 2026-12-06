/**
 * Darkstar: Solar Line — entry point (Foundry VTT v14).
 *
 * Time: reads game.time.worldTime on load and on every updateWorldTime; never sums deltas,
 * never writes to the clock, never uses a real-time clock as game time.
 *
 * Forward compatibility: only public, documented v14 APIs are used, with feature detection.
 * No build number is checked, so later v14 builds (e.g. 14.371) load the same code; any
 * unexpected error is contained here instead of breaking the game.
 */
import { createController } from "./core/controller.mjs";
import { setTranslator } from "./core/i18n.mjs";
import { MOD, registerSettings, createFoundryStore } from "./foundry/storage.mjs";
import { TimeAdapter } from "./foundry/time.mjs";
import { SolarLineHud } from "./foundry/hud.mjs";
import { createConsoleClass } from "./foundry/console.mjs";
import { createBoardClass } from "./foundry/board.mjs";
import { audit } from "./foundry/audit.mjs";
import { canonInstants } from "./core/canon.mjs";

const state = { time: null, ctrl: null, hud: null, ConsoleApp: null, console: null, CrisisApp: null, FreemanApp: null, crisis: null, freeman: null, queued: false, reevaluate: false };

/** Contain errors: a broken HUD must never break the table. */
function safe(fn) {
  return (...args) => {
    try {
      return fn(...args);
    } catch (err) {
      console.error("Darkstar: Solar Line |", err);
    }
  };
}

/** One cycle per frame, however many events (core + calendar) arrived. */
function scheduleCycle({ reevaluate = false } = {}) {
  state.reevaluate ||= reevaluate;
  if (state.queued) return;
  state.queued = true;
  const run = safe(() => {
    state.queued = false;
    if (!state.time) return;
    if (state.reevaluate) {
      state.reevaluate = false;
      state.time.reevaluate();
    }
    state.hud?.render();
    if (state.console?.rendered) state.console.refreshLive();
    if (state.crisis?.rendered) state.crisis.refresh();
    if (state.freeman?.rendered) state.freeman.refresh();
  });
  if (typeof requestAnimationFrame === "function") requestAnimationFrame(run);
  else setTimeout(run, 0);
}

function openCrisis() {
  if (!state.CrisisApp) return;
  state.crisis ??= new state.CrisisApp();
  state.crisis.render({ force: true });
}

function openFreeman() {
  if (!state.FreemanApp) return;
  state.freeman ??= new state.FreemanApp();
  state.freeman.render({ force: true });
}

function openConsole() {
  if (!game.user?.isGM || !state.ConsoleApp) return;
  if (!state.console) state.console = new state.ConsoleApp();
  state.console.render({ force: true });
}

Hooks.once(
  "init",
  safe(() => {
    setTranslator((key, data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key)));
    const AppV2 = globalThis.foundry?.applications?.api?.ApplicationV2;
    // The settings menu requires an ApplicationV2 subclass; this one only opens the real console,
    // which is built on "ready" because it needs the controller and the time adapter.
    const MenuApp = AppV2
      ? class SolarLineMenu extends AppV2 {
          async render() {
            openConsole();
            return this;
          }
        }
      : null;
    registerSettings({
      onPublic: () => scheduleCycle(),
      onLocal: () => scheduleCycle(),
      onProvider: () => scheduleCycle({ reevaluate: true }),
      MenuApp
    });
    game.keybindings.register(MOD, "openConsole", {
      name: "DSL.Keys.OpenConsole.Name",
      hint: "DSL.Keys.OpenConsole.Hint",
      editable: [],
      restricted: true,
      onDown: () => {
        openConsole();
        return true;
      }
    });
    game.keybindings.register(MOD, "toggle", {
      name: "DSL.Keys.Toggle.Name",
      editable: [],
      onDown: () => {
        game.settings.set(MOD, "collapsed", !game.settings.get(MOD, "collapsed"));
        return true;
      }
    });
  })
);

Hooks.once(
  "ready",
  safe(() => {
    state.time = new TimeAdapter({
      game,
      get SimpleCalendar() {
        return globalThis.SimpleCalendar;
      },
      localize: (s) => game.i18n.localize(s),
      preference: () => game.settings.get(MOD, "calendarProvider")
    });
    state.ctrl = createController({
      store: createFoundryStore(),
      isGM: () => !!game.user?.isGM,
      makeId: () => foundry.utils.randomID(12),
      canon: (stored) => canonInstants({ provider: state.time.provider, launchAnchor: stored?.canonAnchor ?? null }),
      clock: () => state.time.now()
    });
    if (game.user.isGM && globalThis.foundry?.applications?.api?.ApplicationV2) {
      state.ConsoleApp = createConsoleClass({ ctrl: state.ctrl, time: state.time, onChange: () => scheduleCycle() });
    }
    if (globalThis.foundry?.applications?.api?.ApplicationV2) {
      state.CrisisApp = createBoardClass({ ctrl: state.ctrl, section: "crisis" });
      state.FreemanApp = createBoardClass({ ctrl: state.ctrl, section: "freeman" });
    }
    state.hud = new SolarLineHud({ ctrl: state.ctrl, time: state.time, openConsole, openCrisis, openFreeman });
    state.hud.mount();
    const mod = game.modules.get(MOD);
    if (mod) {
      mod.api = Object.freeze({
        openConsole,
        openCrisis,
        openFreeman,
        audit,
        diagnostic: () => (game.user.isGM ? structuredClone(state.time.diagnostic) : null),
        /** Layout check for support: where the strip is and what sits on top of it. No schedule data. */
        debug: () => {
          const root = document.getElementById("darkstar-solar-line-hud");
          const r = root?.getBoundingClientRect();
          const cs = root ? getComputedStyle(root) : null;
          const probe = r && r.width ? document.elementFromPoint(r.left + r.width / 2, r.top + 20) : null;
          return {
            version: mod.version,
            isGM: !!game.user.isGM,
            mounted: !!root,
            hidden: root?.hidden ?? null,
            hasContent: !!root?.innerHTML,
            rect: r ? { left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) } : null,
            viewport: { width: window.innerWidth, height: window.innerHeight },
            position: cs?.position,
            zIndex: cs?.zIndex,
            styleLoaded: cs?.position === "fixed",
            topElement: probe ? `${probe.tagName.toLowerCase()}${probe.id ? "#" + probe.id : ""}${probe.className && typeof probe.className === "string" ? "." + probe.className.split(" ").join(".") : ""}` : null,
            publishedState: state.ctrl.published()?.state ?? null,
            visibleToParty: game.settings.get(MOD, "hudVisible")
          };
        }
      });
    }
  })
);

// Official event: everything is derived from the absolute instant (game.time.worldTime); the delta is ignored.
Hooks.on("updateWorldTime", safe(() => scheduleCycle({ reevaluate: true })));

// Simple Calendar's own event (Reborn and the original share the name): invalidate and re-read only.
Hooks.on("simple-calendar-date-time-change", safe(() => scheduleCycle({ reevaluate: true })));
Hooks.on("simple-calendar-ready", safe(() => scheduleCycle({ reevaluate: true })));

for (const h of ["canvasReady", "collapseSidebar", "renderSceneNavigation", "renderSidebar"]) Hooks.on(h, safe(() => scheduleCycle()));
Hooks.on(
  "updateScene",
  safe((scene, changes) => {
    if (changes?.flags?.[MOD] !== undefined || changes?.active !== undefined) scheduleCycle();
  })
);
