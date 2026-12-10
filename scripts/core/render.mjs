/**
 * Pure rendering (HTML string) of the instrument. Receives only the model already filtered for the
 * audience: nothing here touches private data. No data-* attributes, no tooltips. Inline styles carry
 * only the geometry that is visibly drawn (positions as fractions of the track).
 */
import { finite } from "./math.mjs";
import { t } from "./i18n.mjs";

export function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const f3 = (x) => (Math.round(x * 1000) / 1000).toString();

function sun(side, wounded = false) {
  return `<div class="dsl-sun dsl-sun--${side}${wounded ? " dsl-sun--wounded" : ""}" aria-hidden="true"><span class="dsl-corona"></span><span class="dsl-disc"><span class="dsl-surface"></span><span class="dsl-surface dsl-surface--b"></span><span class="dsl-limb"></span>${
    wounded ? `<span class="dsl-wound"><span class="dsl-lens"></span><span class="dsl-core"></span></span>` : ""
  }</span></div>`;
}

function stranglet(s) {
  const cls = s.estimated ? " dsl-stranglet--estimated" : "";
  return `<div class="dsl-stranglet${cls}" style="--fr:${f3(s.x)}" aria-hidden="true"><span class="dsl-trail"></span><span class="dsl-lens"></span><span class="dsl-core"></span></div>`;
}

export function renderScene(scene, text) {
  const layers = [`<div class="dsl-stars"></div>`];
  if (scene?.kind === "approach") {
    if (scene.scale === "log") {
      const ticks = (scene.ticks ?? [])
        .filter((k) => finite(k.x))
        .map((k) => {
          const cls = ["dsl-mtick", k.passed ? "dsl-mtick--passed" : "", k.next ? "dsl-mtick--next" : ""].filter(Boolean).join(" ");
          return `<span class="${cls}" style="--x:${f3(k.x)}">${k.label ? `<span class="dsl-mtick-label">${esc(k.label)}</span>` : ""}</span>`;
        })
        .join("");
      layers.push(`<div class="dsl-reticle dsl-reticle--log"></div><div class="dsl-mticks" aria-hidden="true">${ticks}</div>`);
    } else if (scene.scale) layers.push(`<div class="dsl-reticle"></div>`);
    if (scene.directional) layers.push(`<div class="dsl-flow"></div>`);
    const w = scene.window;
    if (w?.haze) layers.push(`<div class="dsl-window dsl-window--haze"></div>`);
    else if (w && finite(w.from)) layers.push(`<div class="dsl-window" style="--a:${f3(w.from)};--b:${f3(w.to ?? 1)}"></div>`);
    if (scene.stranglet && finite(scene.stranglet.x)) layers.push(stranglet(scene.stranglet));
    layers.push(sun("right"));
  } else if (scene?.kind === "structure") {
    const p = finite(scene.pct) ? scene.pct / 100 : null;
    layers.push(`<div class="dsl-void"></div>`);
    layers.push(`<div class="dsl-pcticks"></div>`);
    if (p !== null && p > 0) layers.push(`<div class="dsl-stream" style="--p:${f3(p)}"><span class="dsl-stream-flow"></span></div>`);
    layers.push(sun("left", true));
  }
  layers.push(`<div class="dsl-scrim"></div>`);
  return `<div class="dsl-scene" role="img" aria-label="${esc(text ?? "")}">${layers.join("")}</div>`;
}

/**
 * @param {object} model result of buildModel()
 * @param {object} o { id, open, collapsed, isGM, badges:string[], crisis:boolean, freeman:boolean, still:boolean }
 */
export function renderStrip(model, o = {}) {
  if (!model || model.composition === "empty") return "";
  const id = esc(o.id ?? "dsl");
  const classes = ["dsl-strip", `dsl-c-${model.composition}`];
  if (model.private) classes.push("dsl-private");
  if (o.still) classes.push("dsl-still");

  if (o.collapsed) {
    classes.push("dsl-collapsed");
    return `<section class="${classes.join(" ")}" aria-label="${esc(t("DSL.Hud.Region"))}">
<button type="button" class="dsl-expand" aria-label="${esc(t("DSL.Hud.Expand", { text: model.main }))}"><span class="dsl-mini-sun" aria-hidden="true"><span class="dsl-surface"></span></span><span class="dsl-short">${esc(model.main)}</span></button>
</section>`;
  }

  const badges = (o.badges ?? []).map((b) => `<span class="dsl-badge">${esc(b)}</span>`).join("");
  const seal = model.seal ? `<span class="dsl-seal">${esc(model.seal)}</span>` : "";
  const sub = model.sub ? `<span class="dsl-sub">${esc(model.sub)}</span>` : "";
  const warnings = (model.warnings ?? []).map((w) => `<p class="dsl-warning">${esc(w)}</p>`).join("");
  const rows = (model.detail ?? []).map((r) => `<dt>${esc(r.label)}</dt><dd>${esc(r.value)}</dd>`).join("");

  const kit = o.tools ?? [];
  const tools = [`<button type="button" class="dsl-btn dsl-collapse" aria-label="${esc(t("DSL.Hud.Collapse"))}"><span aria-hidden="true">▴</span></button>`];
  if (kit.length) {
    tools.push(`<button type="button" class="dsl-btn dsl-menu-btn" aria-haspopup="menu" aria-expanded="${o.menuOpen ? "true" : "false"}" aria-controls="${id}-menu" aria-label="${esc(t("DSL.Menu.Open"))}"><span class="dsl-burger" aria-hidden="true"><i></i><i></i><i></i></span></button>`);
  }
  if (o.isGM) tools.push(`<button type="button" class="dsl-btn dsl-console-btn" aria-label="${esc(t("DSL.Hud.OpenConsole"))}"><span aria-hidden="true">⚙</span></button>`);
  const menu = kit.length ? renderMenu(kit, { id: `${id}-menu`, open: !!o.menuOpen }) : "";

  return `<section class="${classes.join(" ")}" aria-label="${esc(t("DSL.Hud.Region"))}">
${renderScene(model.scene, model.sceneText)}
<button type="button" class="dsl-read" aria-expanded="${o.open ? "true" : "false"}" aria-controls="${id}-detail">
<span class="dsl-head"><span class="dsl-label">${esc(model.label)}</span>${seal}${badges}</span>
<span class="dsl-main">${esc(model.main)}</span>${sub}
</button>
<div class="dsl-tools">${tools.join("")}</div>
<div class="dsl-detail" id="${id}-detail"${o.open ? "" : " hidden"}><dl>${rows}</dl>${warnings}</div>
</section>${menu}`;
}

const MENU_GLYPH = {
  contacts: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20c1.2-3.8 4-5.5 7-5.5s5.8 1.7 7 5.5"/>',
  net: '<circle cx="12" cy="12" r="2.2"/><path d="M7.5 7.5a6.4 6.4 0 0 0 0 9M16.5 7.5a6.4 6.4 0 0 1 0 9M4.6 4.6a10.4 10.4 0 0 0 0 14.8M19.4 4.6a10.4 10.4 0 0 1 0 14.8"/>',
  crisis: '<path d="M12 3.5 21 19.5H3Z"/><path d="M12 10v4.5M12 17v.5"/>',
  astrogation: '<circle cx="12" cy="12" r="2.6"/><ellipse cx="12" cy="12" rx="9.5" ry="4.2" transform="rotate(-18 12 12)"/><circle cx="20.2" cy="9.4" r="1.3"/>',
  lightlag: '<circle cx="12" cy="13" r="7.5"/><path d="M12 9v4l2.5 2.5M9.5 3h5"/>',
  retrieval: '<path d="M4 8.5 12 4l8 4.5v7L12 20l-8-4.5Z"/><path d="M4 8.5 12 13l8-4.5M12 13v7"/>',
  freeman: '<rect x="5.5" y="10.5" width="13" height="9.5" rx="1.5"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 6.8-1.2"/>'
};

/** The field-kit dropdown: every tool the party can open, under its operation name. */
export function renderMenu(kit, { id = "dsl-menu", open = false } = {}) {
  const items = kit.map((k) => `<button type="button" role="menuitem" class="dsl-menu-item" data-tool="${esc(k.id)}">
<svg class="dsl-menu-ic" viewBox="0 0 24 24" aria-hidden="true">${MENU_GLYPH[k.id] ?? ""}</svg>
<span class="dsl-menu-text"><span class="dsl-menu-name">${esc(k.name)}</span>${k.sub ? `<span class="dsl-menu-sub">${esc(k.sub)}</span>` : ""}</span></button>`).join("");
  return `<nav class="dsl-menu" id="${esc(id)}" role="menu" aria-label="${esc(t("DSL.Menu.Title"))}"${open ? "" : " hidden"}>
<p class="dsl-menu-head">${esc(t("DSL.Menu.Title"))}</p>${items}</nav>`;
}
