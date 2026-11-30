/**
 * Secrecy audit, run by a real PLAYER in their own browser. Searches for the private schedule's
 * random marker in everything this client received or stored. It never reads or prints GM data:
 * it only answers whether the marker showed up, and where.
 */
import { MOD } from "./storage.mjs";

const contains = (obj, needle) => {
  try {
    return JSON.stringify(obj ?? null).includes(needle);
  } catch {
    return false;
  }
};

export function audit(canary) {
  const needle = String(canary ?? "").trim();
  if (!needle.startsWith("DSL-")) return { ok: false, reason: "Pass the marker shown in the GM console (it starts with DSL-)." };
  const where = [];
  const check = (name, fn) => {
    try {
      if (fn()) where.push(name);
    } catch {
      /* source unavailable on this client */
    }
  };
  const docs = (coll) => (coll && typeof coll.values === "function" ? [...coll.values()].map((d) => d?.toObject?.() ?? d) : coll);
  check("game.data (initial server payload)", () => contains(game.data, needle));
  check("world settings", () => contains(docs(game.settings.storage.get("world")), needle));
  check("all stored settings", () => {
    const all = [];
    for (const [, v] of game.settings.storage) all.push(docs(v));
    return contains(all, needle);
  });
  check("users (flags)", () => contains(game.users?.contents?.map((u) => u.toObject()), needle));
  check("localStorage", () => {
    for (let i = 0; i < localStorage.length; i++) if ((localStorage.getItem(localStorage.key(i)) ?? "").includes(needle)) return true;
    return false;
  });
  check("page DOM", () => document.documentElement.outerHTML.includes(needle));
  const pub = game.settings.get(MOD, "public");
  return {
    ok: true,
    user: game.user?.name,
    isGM: !!game.user?.isGM,
    found: where.length > 0,
    where,
    publicProjection: pub ? { state: pub.state, fields: Object.keys(pub.data ?? {}) } : null,
    warning: game.user?.isGM ? "Run this audit from a PLAYER account; on the GM the marker is expected." : null
  };
}
