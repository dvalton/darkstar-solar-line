// Plugs lang/en.json into the core translator, as Foundry does with game.i18n.
import { readFileSync } from "node:fs";
import { setTranslator, makeTranslator } from "../scripts/core/i18n.mjs";
const dict = JSON.parse(readFileSync(new URL("../lang/en.json", import.meta.url), "utf8"));
setTranslator(makeTranslator(dict));
export { dict };
