// Copies the pure functions from calc.mjs into index.html (between the BEGIN/END CALC markers).
// Run after editing calc.mjs:  node sync-calc.mjs
// Not a build step: index.html always works on its own; this just keeps the two copies identical.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const here = (f) => fileURLToPath(new URL(f, import.meta.url));
const BEGIN = "// ===== BEGIN CALC =====";
const END = "// ===== END CALC =====";

export function calcBlock(src) {
  const a = src.indexOf(BEGIN);
  const b = src.indexOf(END);
  if (a < 0 || b < a) throw new Error("CALC markers not found");
  return src.slice(a, b + END.length);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const block = calcBlock(readFileSync(here("./calc.mjs"), "utf8"));
  const html = readFileSync(here("./index.html"), "utf8");
  const old = calcBlock(html);
  writeFileSync(here("./index.html"), html.replace(old, () => block));
  console.log(old === block ? "index.html already in sync." : "index.html updated from calc.mjs.");
}
