/**
 * Settings registration and per-compartment storage.
 *
 *  public            world  — minimal projection released to the party (every client receives it)
 *  dscPublic         world  — DSC signals released to the party
 *  hudVisible        world  — HUD visibility in the world (scene: flag on the scene)
 *  calendarProvider  world  — auto | native | hours
 *  privateStorage    world  — "user" (GM user-scope setting) | "browser" (GM localStorage)
 *  privateUser       user   — private schedule (user scope, tied to the GM account)
 *  privateBrowser    client — alternative: never leaves the GM's browser
 *  gmMode, collapsed, offset, motion  client — local preferences
 *
 * NOTE: world settings reach every client even with config:false, so nothing private goes there.
 * Isolation of the "user" scope must be confirmed at the table with the audit (see README);
 * "browser" mode is the fallback.
 */
export const MOD = "darkstar-solar-line";

export function registerSettings({ onPublic, onLocal, onProvider, MenuApp }) {
  const s = game.settings;
  s.register(MOD, "public", { scope: "world", config: false, type: Object, default: null, onChange: onPublic });
  s.register(MOD, "dscPublic", { scope: "world", config: false, type: Object, default: { enabled: false, signals: [] }, onChange: onPublic });
  s.register(MOD, "crisisPublic", { scope: "world", config: false, type: Object, default: null, onChange: onPublic });
  s.register(MOD, "freemanPublic", { scope: "world", config: false, type: Object, default: null, onChange: onPublic });
  s.register(MOD, "hudVisible", { name: "DSL.Settings.HudVisible.Name", hint: "DSL.Settings.HudVisible.Hint", scope: "world", config: true, type: Boolean, default: true, onChange: onPublic });
  s.register(MOD, "calendarProvider", {
    name: "DSL.Settings.Provider.Name",
    hint: "DSL.Settings.Provider.Hint",
    scope: "world",
    config: true,
    type: String,
    choices: { auto: "DSL.Settings.Provider.auto", native: "DSL.Settings.Provider.native", hours: "DSL.Settings.Provider.hours" },
    default: "auto",
    onChange: onProvider
  });
  s.register(MOD, "privateStorage", {
    name: "DSL.Settings.Storage.Name",
    hint: "DSL.Settings.Storage.Hint",
    scope: "world",
    config: true,
    restricted: true,
    type: String,
    choices: { user: "DSL.Settings.Storage.user", browser: "DSL.Settings.Storage.browser" },
    default: "user",
    onChange: (v) => migratePrivate(v).finally(onLocal)
  });
  s.register(MOD, "privateUser", { scope: "user", config: false, type: Object, default: null, onChange: onLocal });
  s.register(MOD, "privateBrowser", { scope: "client", config: false, type: Object, default: null, onChange: onLocal });
  s.register(MOD, "gmMode", { scope: "client", config: false, type: String, default: "none", onChange: onLocal });
  s.register(MOD, "collapsed", { scope: "client", config: false, type: Boolean, default: false, onChange: onLocal });
  s.register(MOD, "offset", {
    name: "DSL.Settings.Offset.Name",
    hint: "DSL.Settings.Offset.Hint",
    scope: "client",
    config: true,
    type: Number,
    range: { min: 0, max: 240, step: 4 },
    default: 8,
    onChange: onLocal
  });
  s.register(MOD, "motion", {
    name: "DSL.Settings.Motion.Name",
    hint: "DSL.Settings.Motion.Hint",
    scope: "client",
    config: true,
    type: String,
    choices: { auto: "DSL.Settings.Motion.auto", on: "DSL.Settings.Motion.on", off: "DSL.Settings.Motion.off" },
    default: "auto",
    onChange: onLocal
  });
  if (MenuApp) {
    s.registerMenu(MOD, "console", {
      name: "DSL.Settings.Menu.Name",
      label: "DSL.Settings.Menu.Label",
      hint: "DSL.Settings.Menu.Hint",
      icon: "fa-solid fa-sun",
      type: MenuApp,
      restricted: true
    });
  }
}

const privateKey = () => (game.settings.get(MOD, "privateStorage") === "browser" ? "privateBrowser" : "privateUser");

/** Store injected into the controller. */
export function createFoundryStore() {
  return {
    publicState: { read: () => game.settings.get(MOD, "public"), write: (v) => game.settings.set(MOD, "public", v) },
    dscPublic: { read: () => game.settings.get(MOD, "dscPublic"), write: (v) => game.settings.set(MOD, "dscPublic", v) },
    crisisPublic: { read: () => game.settings.get(MOD, "crisisPublic"), write: (v) => game.settings.set(MOD, "crisisPublic", v) },
    freemanPublic: { read: () => game.settings.get(MOD, "freemanPublic"), write: (v) => game.settings.set(MOD, "freemanPublic", v) },
    private: {
      read: () => (game.user?.isGM ? game.settings.get(MOD, privateKey()) : null),
      write: (v) => {
        if (!game.user?.isGM) throw new Error("GM only");
        return game.settings.set(MOD, privateKey(), v);
      }
    },
    prefs: { read: (k) => game.settings.get(MOD, k), write: (k, v) => game.settings.set(MOD, k, v) }
  };
}

/** Moves the private schedule between the two private compartments (GM only). */
export async function migratePrivate(target) {
  if (!game.user?.isGM) return;
  const from = target === "browser" ? "privateUser" : "privateBrowser";
  const to = target === "browser" ? "privateBrowser" : "privateUser";
  const value = game.settings.get(MOD, from);
  if (value && !game.settings.get(MOD, to)) await game.settings.set(MOD, to, value);
  if (value) await game.settings.set(MOD, from, null);
}

/** Party visibility: world + current scene. Not a knowledge state. */
export function visibleToParty(scene = globalThis.canvas?.scene ?? game.scenes?.viewed) {
  if (!game.settings.get(MOD, "hudVisible")) return false;
  if (scene?.getFlag?.(MOD, "hidden") === true) return false;
  return true;
}
