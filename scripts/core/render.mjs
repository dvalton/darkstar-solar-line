/**
 * Pure rendering (HTML string) of the instrument. Receives only the model already filtered for the
 * audience: nothing here touches private data. No data-* attributes, no tooltips. Inline styles carry
 * only the geometry that is visibly drawn (positions as fractions of the track).
 */
import { finite } from "./math.mjs";
import { t } from "./i18n.mjs";
import { DSC_DIMENSIONS } from "./projection.mjs";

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
 * @param {object} o { id, open, collapsed, dscOpen, isGM, badges:string[], dsc:{signals:[], private?:object}|null, still:boolean }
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

  const tools = [`<button type="button" class="dsl-btn dsl-collapse" aria-label="${esc(t("DSL.Hud.Collapse"))}"><span aria-hidden="true">▴</span></button>`];
  if (o.dsc) {
    const n = o.dsc.signals?.length ?? 0;
    tools.push(`<button type="button" class="dsl-btn dsl-dsc-btn" aria-expanded="${o.dscOpen ? "true" : "false"}" aria-controls="${id}-dsc">DSC${n ? ` · ${n}` : ""}</button>`);
  }
  if (o.isGM) tools.push(`<button type="button" class="dsl-btn dsl-console-btn" aria-label="${esc(t("DSL.Hud.OpenConsole"))}"><span aria-hidden="true">⚙</span></button>`);

  return `<section class="${classes.join(" ")}" aria-label="${esc(t("DSL.Hud.Region"))}">
${renderScene(model.scene, model.sceneText)}
<button type="button" class="dsl-read" aria-expanded="${o.open ? "true" : "false"}" aria-controls="${id}-detail">
<span class="dsl-head"><span class="dsl-label">${esc(model.label)}</span>${seal}${badges}</span>
<span class="dsl-main">${esc(model.main)}</span>${sub}
</button>
<div class="dsl-tools">${tools.join("")}</div>
<div class="dsl-detail" id="${id}-detail"${o.open ? "" : " hidden"}><dl>${rows}</dl>${warnings}</div>
${o.dsc ? renderDsc(o.dsc, id, o.dscOpen) : ""}
</section>`;
}

function renderDsc(dsc, id, open) {
  const signals = (dsc.signals ?? []).map((s) => `<li>${esc(s.text)}</li>`).join("");
  let priv = "";
  if (dsc.private) {
    const rows = DSC_DIMENSIONS.map((k) => {
      const d = dsc.private[k] ?? {};
      return `<dt>${esc(t(`DSL.Dsc.${k}`))}</dt><dd>${esc(t(`DSL.Dsc.${d.state ?? "unknown"}`))}${d.note ? ` — ${esc(d.note)}` : ""}</dd>`;
    }).join("");
    priv = `<p class="dsl-dsc-sub">${esc(t("DSL.Dsc.PrivateSub"))}</p><dl>${rows}</dl>`;
  }
  return `<div class="dsl-dsc" id="${id}-dsc"${open ? "" : " hidden"}>
<p class="dsl-dsc-title">${esc(t("DSL.Dsc.Title"))}</p>
${signals ? `<ul>${signals}</ul>` : `<p class="dsl-dsc-empty">${esc(t("DSL.Dsc.Empty"))}</p>`}
${priv}
</div>`;
}
