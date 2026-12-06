/**
 * Minimal in-place DOM patch. Rebuilding innerHTML on every world-time tick (Simple Calendar's
 * running clock fires every second) restarts every CSS animation, so the Sun looked frozen.
 * This keeps existing nodes and only updates text, attributes and changed subtrees.
 */
export function patchHTML(container, html) {
  const tpl = document.createElement("template");
  tpl.innerHTML = html;
  syncChildren(container, tpl.content);
}

const firstClass = (el) => (el.getAttribute?.("class") ?? "").trim().split(/\s+/)[0] ?? "";

function sameKind(a, b) {
  if (a.nodeType !== b.nodeType) return false;
  if (a.nodeType !== 1) return true;
  return a.tagName === b.tagName && firstClass(a) === firstClass(b);
}

function syncAttrs(a, b) {
  for (const { name } of [...a.attributes]) if (!b.hasAttribute(name)) a.removeAttribute(name);
  for (const { name, value } of [...b.attributes]) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
  // Live form state lives in properties, not attributes: keep checkboxes and number fields honest.
  if (a.tagName === "INPUT" && a !== a.ownerDocument?.activeElement) {
    if (a.type === "checkbox" || a.type === "radio") a.checked = b.hasAttribute("checked");
    else if (a.type === "number") a.value = b.getAttribute("value") ?? "";
  }
}

function syncChildren(oldParent, newParent) {
  const olds = [...oldParent.childNodes];
  const news = [...newParent.childNodes];
  news.forEach((b, i) => {
    const a = olds[i];
    if (!a) oldParent.appendChild(b.cloneNode(true));
    else if (!sameKind(a, b)) oldParent.replaceChild(b.cloneNode(true), a);
    else if (a.nodeType !== 1) {
      if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue;
    } else {
      syncAttrs(a, b);
      syncChildren(a, b);
    }
  });
  for (let i = olds.length - 1; i >= news.length; i--) oldParent.removeChild(olds[i]);
}
