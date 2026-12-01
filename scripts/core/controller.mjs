/**
 * Audience controller. Foundry-independent: it receives an injected store with four separate
 * compartments:
 *   publicState → representation released to the party (shared)
 *   dscPublic   → DSC signals released to the party (shared)
 *   private     → GM schedule and notes (never shared)
 *   prefs       → local preferences (GM mode, collapsed, offset)
 * The publication draft lives only in memory and disappears on cancel or reload.
 */
import { isState } from "./math.mjs";
import { buildProjection, buildPrivateView, normalizePrivate, isValidProjection, validateForState, applyCanon } from "./projection.mjs";
import { t } from "./i18n.mjs";

export function normalizeDscPublic(x) {
  if (!x || typeof x !== "object") return { enabled: false, signals: [] };
  const signals = Array.isArray(x.signals)
    ? x.signals
        .filter((s) => s && typeof s.text === "string" && s.text.trim())
        .map((s) => ({ id: String(s.id ?? ""), text: s.text.trim().slice(0, 200) }))
    : [];
  return { enabled: x.enabled === true, signals };
}

/**
 * @param {object} o
 * @param {(stored:object)=>object|null} [o.canon] canon instants for a stored schedule (see core/canon.mjs canonInstants)
 */
export function createController({ store, isGM, makeId = () => Math.random().toString(36).slice(2, 10), canon = () => null }) {
  let draft = null; // { state } — memory only
  const gmOnly = () => {
    if (!isGM()) throw new Error(t("DSL.Error.GmOnly"));
  };
  const readStored = () => (isGM() ? normalizePrivate(store.private.read()) : null);
  /** Effective schedule (canon applied). This is what views, previews and publication use. */
  const readPrivate = () => {
    const p = readStored();
    return p ? applyCanon(p, p.useCanon ? canon(p) : null) : null;
  };

  return {
    // ---------- public reading (any client) ----------
    published() {
      const p = store.publicState.read();
      return isValidProjection(p) ? p : null;
    },
    dscPublic() {
      return normalizeDscPublic(store.dscPublic.read());
    },

    // ---------- GM view (private, local) ----------
    gmMode() {
      const m = store.prefs.read("gmMode");
      return isState(m) ? m : "none";
    },
    async setGmMode(state) {
      gmOnly();
      if (!isState(state)) throw new Error(t("DSL.Error.UnknownState"));
      await store.prefs.write("gmMode", state); // local preference: never touches shared storage
    },
    gmView(now) {
      if (!isGM()) return null;
      return buildPrivateView(this.gmMode(), readPrivate(), { now });
    },

    // ---------- private schedule ----------
    /** Effective schedule (canon applied). */
    privateSchedule() {
      return isGM() ? readPrivate() : null;
    },
    /** Stored schedule as typed by the GM (manual values kept even in canon mode). */
    storedSchedule() {
      return isGM() ? readStored() : null;
    },
    canonStatus() {
      if (!isGM()) return null;
      const p = readStored();
      return canon(p) ?? null;
    },
    async savePrivate(changes) {
      gmOnly();
      const p = normalizePrivate({ ...readStored(), ...changes });
      if (!p.canary) p.canary = `DSL-${makeId()}${makeId()}`;
      await store.private.write(p);
      return p;
    },

    // ---------- party draft ----------
    draft() {
      return draft ? { ...draft } : null;
    },
    setDraft(state) {
      gmOnly();
      if (!isState(state)) throw new Error(t("DSL.Error.UnknownState"));
      draft = { state };
    },
    cancelDraft() {
      draft = null;
    },
    /** Exact preview of what the party will see if applied now. Writes nothing. */
    preview(now) {
      if (!isGM()) return null;
      const state = draft?.state ?? this.published()?.state ?? null;
      if (!state) return { state: null, ok: false, errors: [], projection: null };
      return { state, ...buildProjection(state, readPrivate(), { now, previous: this.published() }) };
    },
    draftErrors(now) {
      return draft ? validateForState(draft.state, readPrivate(), { now, publish: true }) : [];
    },
    /** The only path that publishes to the party. */
    async applyToParty(now) {
      gmOnly();
      const state = draft?.state ?? this.published()?.state;
      if (!state) return { ok: false, errors: [{ field: "state", label: t("DSL.Field.state"), message: t("DSL.Error.ChooseState") }] };
      const r = buildProjection(state, readPrivate(), { now, previous: this.published() });
      if (!r.ok) return r;
      await store.publicState.write(r.projection);
      draft = null;
      return r;
    },

    // ---------- DSC ----------
    async setDscEnabled(enabled) {
      gmOnly();
      await store.dscPublic.write({ ...this.dscPublic(), enabled: !!enabled });
    },
    async publishSignal(text) {
      gmOnly();
      const s = String(text ?? "").trim();
      if (!s) return false;
      const d = this.dscPublic();
      await store.dscPublic.write({ ...d, signals: [...d.signals, { id: makeId(), text: s.slice(0, 200) }] });
      return true;
    },
    async withdrawSignal(id) {
      gmOnly();
      const d = this.dscPublic();
      await store.dscPublic.write({ ...d, signals: d.signals.filter((s) => s.id !== id) });
    }
  };
}
