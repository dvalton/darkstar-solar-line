/**
 * Player windows (every user): the Crisis dashboard and the Free the Freeman tracker.
 * Both render published projections only.
 */
import { renderCrisisBoard, renderFreemanBoard } from "../core/board.mjs";
import { patchHTML } from "./patch.mjs";

const MOD = "darkstar-solar-line";

export function createBoardClass({ ctrl, section }) {
  const { ApplicationV2 } = foundry.applications.api;
  const crisis = section === "crisis";
  return class DslBoard extends ApplicationV2 {
    static DEFAULT_OPTIONS = {
      id: crisis ? "darkstar-solar-line-crisis" : "darkstar-solar-line-freeman",
      classes: ["dsl-board-app", crisis ? "dsl-board-app--crisis" : "dsl-board-app--freeman"],
      tag: "section",
      window: { title: crisis ? "DSL.Board.CrisisTitle" : "DSL.Board.FreemanTitle", icon: crisis ? "fa-solid fa-triangle-exclamation" : "fa-solid fa-key", resizable: true },
      position: { width: crisis ? 820 : 760, height: "auto" }
    };

    _html() {
      return crisis
        ? renderCrisisBoard({ crisis: ctrl.crisisPublished(), reports: ctrl.dscPublic().signals, tab: this.tab })
        : renderFreemanBoard({ freeman: ctrl.freemanPublished() });
    }

    _motion() {
      try {
        return game.settings.get(MOD, "motion");
      } catch {
        return "auto";
      }
    }

    async _renderHTML() {
      const div = document.createElement("div");
      const motion = this._motion();
      div.className = `dsl-board-root${motion === "off" ? " dsl-still" : ""}${motion === "on" ? " dsl-force-motion" : ""}`;
      div.innerHTML = this._html();
      return div;
    }

    _replaceHTML(result, content) {
      content.replaceChildren(result);
    }

    _onRender() {
      if (crisis) this._contactsButton();
      if (this._listening === this.element) return;
      this._listening = this.element;
      this.element.addEventListener("click", (ev) => {
        const b = ev.target.closest(".dsl-board-tab");
        if (!b) return;
        this.tab = b.dataset.tab;
        this.refresh();
      });
    }

    /** A header button to the Campaign Setting's Contact Index, when that module is active. */
    _contactsButton() {
      const api = game.modules.get("darkstar-campaign-setting");
      const header = this.window?.header ?? this.element?.querySelector(".window-header");
      if (!api?.active || !api.api?.contacts || !header || header.querySelector(".dsl-contacts")) return;
      const b = document.createElement("button");
      b.type = "button";
      b.className = "header-control icon fa-solid fa-address-book dsl-contacts";
      b.dataset.tooltip = game.i18n.localize("DSL.Board.Contacts");
      b.setAttribute("aria-label", b.dataset.tooltip);
      b.addEventListener("click", (ev) => { ev.stopPropagation(); api.api.contacts.open(); });
      const close = header.querySelector("[data-action='close']");
      header.insertBefore(b, close ?? null);
    }

    /** Live update without rebuilding the window. */
    refresh() {
      const root = this.element?.querySelector(".dsl-board-root");
      if (root) patchHTML(root, this._html());
    }
  };
}
