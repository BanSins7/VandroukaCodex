import fs from "node:fs";
import path from "node:path";

const root = process.cwd();

const read = (relative) =>
  fs.readFileSync(path.join(root, relative), "utf8");

const events = read("client/src/landing/pages/Events.tsx");
const animation = read(
  "client/src/landing/components/AnimatedPresenceGrid.tsx",
);

const checks = [
  [
    "Events page imports animated grid",
    events.includes(
      'import { AnimatedPresenceGrid } from "../components/AnimatedPresenceGrid";',
    ),
  ],
  [
    "Events page wraps cards in animated grid",
    events.includes("<AnimatedPresenceGrid>") &&
      events.includes("</AnimatedPresenceGrid>"),
  ],
  [
    "Animation keeps removed cards for exit transition",
    animation.includes("exitingKeysRef") &&
      animation.includes("exitCacheRef"),
  ],
  [
    "Animation smooths layout changes with FLIP",
    animation.includes("getBoundingClientRect") &&
      animation.includes("deltaX") &&
      animation.includes("deltaY"),
  ],
  [
    "Cards animate on entry",
    animation.includes("translateY(14px) scale(0.965)"),
  ],
  [
    "Cards animate on exit",
    animation.includes("translateY(-8px) scale(0.97)"),
  ],
  [
    "Reduced motion preference is respected",
    animation.includes("prefers-reduced-motion: reduce"),
  ],
];

let failed = 0;

for (const [label, ok] of checks) {
  if (ok) {
    console.log(`PASS ${label}`);
  } else {
    failed += 1;
    console.error(`FAIL ${label}`);
  }
}

if (failed > 0) {
  console.error(`Events card animation QA failed: ${failed} check(s)`);
  process.exit(1);
}

console.log(`Events card animation QA passed: ${checks.length}/${checks.length}`);
