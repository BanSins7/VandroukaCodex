#!/usr/bin/env node
/** Rewrites .jpg/.jpeg/.png paths in src/ to .webp */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const srcDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "src");

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

const re = /(\/[^"'`\s]+)\.(jpe?g|png)/gi;
let files = 0;
let replacements = 0;

for (const file of walk(srcDir)) {
  const before = fs.readFileSync(file, "utf8");
  const after = before.replace(re, (_, base) => {
    replacements += 1;
    return `${base}.webp`;
  });
  if (after !== before) {
    fs.writeFileSync(file, after);
    files += 1;
  }
}

console.log(`updated ${files} files, ${replacements} paths`);
