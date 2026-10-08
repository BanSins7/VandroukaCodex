import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const eventsPath = path.join(root, "client/src/landing/pages/Events.tsx");
const events = fs.readFileSync(eventsPath, "utf8");

const checks = [
  [
    "motion/react is available on Events page",
    events.includes('import { motion, AnimatePresence } from "motion/react";'),
  ],
  [
    "AnimatePresence stays mounted around the event list",
    events.includes('<AnimatePresence mode="popLayout" initial={false}>') &&
      events.includes("</AnimatePresence>"),
  ],
  [
    "event cards use stable keyed motion wrappers",
    events.includes('layout="position"') &&
      events.includes("key={event.id}") &&
      events.includes('data-events-motion-card=""'),
  ],
  [
    "new cards fade and rise in",
    events.includes("initial={{ opacity: 0, y: 14, scale: 0.97 }}") &&
      events.includes("animate={{ opacity: 1, y: 0, scale: 1 }}"),
  ],
  [
    "removed cards animate out",
    events.includes("exit={{ opacity: 0, y: -10, scale: 0.97 }}"),
  ],
  [
    "remaining cards receive layout transition",
    events.includes("duration: 0.34") &&
      events.includes("ease: [0.22, 1, 0.36, 1]"),
  ],
  [
    "event links remain full square cards inside motion wrapper",
    events.includes(
      'className="group relative block aspect-square h-full w-full overflow-hidden rounded-3xl bg-neutral-100 transition-transform duration-300 md:hover:-translate-y-2"',
    ),
  ],
  [
    "old conditional map wrapper is gone so zero-card exits can finish",
    !events.includes("{events.length > 0 ? ("),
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

if (failed) {
  console.error(`Events animation QA failed: ${failed}/${checks.length}`);
  process.exit(1);
}

console.log(`Events animation QA passed: ${checks.length}/${checks.length}`);
