/**
 * DSC Board window (every user). Shows only published projections: Crisis and Free the Freeman.
 */
import { renderBoard } from "../core/board.mjs";
import { patchHTML } from "./patch.mjs";

export function createBoardClass({ ctrl, time }) {
  const { ApplicationV2 } = foundry.applications.api;
  return class DscBoard extends ApplicationV2 {
    static DEFAULT_OPTIONS = {
      id: "darkstar-solar-line-board",
      classes: ["dsl-board-app"],
      tag: "section",
      window: { title: "DSL.Board.Title", icon: "fa-solid fa-satellite-dish", resizable: true },
      position: { width: 820, height: "auto" }
    };

    constructor(...args) {
      super(...args);
      this.tab = "crisis";
    }

    _html() {
      return renderBoard({
        crisis: ctrl.crisisPublished(),
        freeman: ctrl.freemanPublished(),
        reports: ctrl.dscPublic().signals,
        tab: this.tab,
        date: (x) => time.format(x)
      });
    }

    async _renderHTML() {
      const div = document.createElement("div");
      div.className = "dsl-board-root";
      div.innerHTML = this._html();
      return div;
    }

    _replaceHTML(result, content) {
      content.replaceChildren(result);
    }

    _onRender() {
      if (this._listening === this.element) return;
      this._listening = this.element;
      this.element.addEventListener("click", (ev) => {
        const b = ev.target.closest(".dsl-board-tab");
        if (!b) return;
        this.tab = b.dataset.tab === "freeman" ? "freeman" : "crisis";
        this.refresh();
      });
    }

    /** Live update without rebuilding the window. */
    refresh() {
      const root = this.element?.querySelector(".dsl-board-root");
      if (root) patchHTML(root, this._html());
    }
  };
}
