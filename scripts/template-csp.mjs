// Refresh only the dashboard script allowlist after changing bundled templates.
import { bridge } from "../public/_palette.js";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";

const root = new URL("../public/templates/", import.meta.url);
const hashes = new Set(["'sha256-" + createHash("sha256").update(bridge).digest("base64") + "'"]);
for (const name of readdirSync(root).sort()) {
  if (!name.endsWith(".html")) continue;
  const text = readFileSync(new URL(name, root), "utf8").replaceAll("\r\n", "\n");
  for (const [, script] of text.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
    hashes.add("'sha256-" + createHash("sha256").update(script).digest("base64") + "'");
  }
}
const file = new URL("../vercel.json", import.meta.url);
const policy = readFileSync(file, "utf8");
const updated = policy.replace(/default-src 'self'; .*?style-src/g,
  "default-src 'self'; img-src 'self' data:; script-src 'self' " + [...hashes].join(" ") + "; style-src");
if (updated !== policy) {
  if (process.argv.includes("--check")) throw new Error("Run node scripts/template-csp.mjs");
  writeFileSync(file, updated);
}
