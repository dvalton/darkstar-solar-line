/**
 * Minimal translation hook. Core modules call t(); the Foundry layer plugs in game.i18n,
 * tests plug in lang/en.json directly. Placeholders use Foundry's {name} syntax.
 */
let impl = (key) => key;

export function setTranslator(fn) {
  impl = typeof fn === "function" ? fn : (key) => key;
}

export function t(key, data) {
  return impl(key, data);
}

export function makeTranslator(dict) {
  return (key, data) => {
    const s = key.split(".").reduce((o, p) => (o == null ? undefined : o[p]), dict);
    if (typeof s !== "string") return key;
    if (!data) return s;
    return s.replace(/\{(\w+)\}/g, (m, k) => (k in data ? String(data[k]) : m));
  };
}
