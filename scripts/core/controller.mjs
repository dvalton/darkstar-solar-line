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
import { validatePack, buildCrisisProjection, buildFreemanProjection, isValidCrisisProjection, isValidFreemanProjection, crisisChanges, clampMetric } from "./crisis.mjs";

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
export function createController({ store, isGM, makeId = () => Math.random().toString(36).slice(2, 10), canon = () => null, clock = () => null }) {
  let draft = null; // { state } — memory only
  const gmOnly = () => {
    if (!isGM()) throw new Error(t("DSL.Error.GmOnly"));
  };
  const readStored = () => (isGM() ? normalizePrivate(store.private.read()) : null);
  /** Effective schedule (canon applied). This is what views, previews and publication use. */
  const readPrivate = () => {
    const p = readStored();
    return p ? applyCanon(p, canon(p)) : null;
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

    // ---------- Crisis & Free the Freeman ----------
    crisisPublished() {
      const p = store.crisisPublic?.read();
      return isValidCrisisProjection(p) ? p : null;
    },
    freemanPublished() {
      const p = store.freemanPublic?.read();
      return isValidFreemanProjection(p) ? p : null;
    },
    pack() {
      return isGM() ? readStored().pack : null;
    },
    /** Imports a content pack into private storage. Returns validation errors, publishes nothing. */
    async importPack(raw) {
      gmOnly();
      const r = validatePack(raw);
      if (!r.ok) return r;
      const cur = readStored();
      // Importing starts the crisis from the pack's opening values; GM reveals are kept.
      await store.private.write(normalizePrivate({ ...cur, pack: r.pack, crisis: { values: {}, reveal: cur.crisis?.reveal ?? {} } }));
      await this.syncCrisis();
      await this.syncFreeman();
      return r;
    },
    /** Back to the pack's opening values (reveals untouched). */
    async resetCrisisValues() {
      gmOnly();
      const cur = readStored();
      if (!cur.pack) return;
      await store.private.write(normalizePrivate({ ...cur, crisis: { values: {}, reveal: cur.crisis?.reveal ?? {} } }));
      await this.syncCrisis();
    },
    async removePack() {
      gmOnly();
      await store.private.write(normalizePrivate({ ...readStored(), pack: null }));
      if (this.crisisPublished()) await store.crisisPublic.write(null);
      if (this.freemanPublished()) await store.freemanPublic.write(null);
    },
    crisisState() {
      return isGM() ? readStored().crisis : null;
    },
    freemanState() {
      return isGM() ? readStored().freeman : null;
    },
    async setMetric(id, value) {
      gmOnly();
      const p = readStored();
      const m = p.pack?.crisis.metrics.find((x) => x.id === id);
      if (!m) return;
      await store.private.write(normalizePrivate({ ...p, crisis: { ...p.crisis, values: { ...p.crisis.values, [id]: clampMetric(m, Number(value)) } } }));
      await this.syncCrisis();
    },
    async setCrisisReveal(id, on) {
      gmOnly();
      const p = readStored();
      await store.private.write(normalizePrivate({ ...p, crisis: { ...p.crisis, reveal: { ...p.crisis.reveal, [id]: !!on } } }));
      await this.syncCrisis();
    },
    async setFreemanUnlocked(on) {
      gmOnly();
      const p = readStored();
      await store.private.write(normalizePrivate({ ...p, freeman: { ...p.freeman, unlocked: !!on } }));
      await this.syncFreeman();
    },
    async setFreemanReveal(id, on) {
      gmOnly();
      const p = readStored();
      await store.private.write(normalizePrivate({ ...p, freeman: { ...p.freeman, reveal: { ...p.freeman.reveal, [id]: !!on } } }));
      await this.syncFreeman();
    },
    crisisPending() {
      const p = isGM() ? readStored() : null;
      return p?.pack ? crisisChanges(p.pack, p.crisis, this.crisisPublished()) : [];
    },
    previewCrisis(now) {
      const p = isGM() ? readStored() : null;
      return p?.pack ? buildCrisisProjection(p.pack, p.crisis, { now, previous: this.crisisPublished() }) : null;
    },
    previewFreeman(now) {
      const p = isGM() ? readStored() : null;
      return p?.pack ? buildFreemanProjection(p.pack, p.freeman, { now, previous: this.freemanPublished() }) : null;
    },
    /**
     * Crisis and Free the Freeman show what the characters perceive, so they follow the GM's
     * private state live: every change re-projects through the allow-list (never the pack itself).
     */
    async syncCrisis(now = clock()) {
      gmOnly();
      const proj = this.previewCrisis(now);
      if (!proj) return { ok: false };
      const cur = this.crisisPublished();
      const same = (a, b) => JSON.stringify([a.metrics, a.consequences, a.history]) === JSON.stringify([b.metrics, b.consequences, b.history]);
      if (cur && same(cur, proj)) return { ok: true, projection: cur, unchanged: true };
      await store.crisisPublic.write(proj);
      return { ok: true, projection: proj };
    },
    async syncFreeman(now = clock()) {
      gmOnly();
      const proj = this.previewFreeman(now);
      if (!proj) return { ok: false };
      const cur = this.freemanPublished();
      const strip = ({ rev, publishedAt, ...rest }) => JSON.stringify(rest);
      if (cur && strip(cur) === strip(proj)) return { ok: true, projection: cur, unchanged: true };
      await store.freemanPublic.write(proj);
      return { ok: true, projection: proj };
    },
    publishCrisis(now) {
      return this.syncCrisis(now);
    },
    publishFreeman(now) {
      return this.syncFreeman(now);
    },

    // ---------- DSC field reports ----------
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
