import "../src/env.js";
import { importBelarusByCatalog } from "../src/catalog/belarusBy.js";

function flag(name: string): boolean { return process.argv.includes(name); }
function positiveIntFlag(prefix: string): number | undefined {
  const raw = process.argv.find((arg) => arg.startsWith(`${prefix}=`))?.split("=")[1];
  if (!raw) return undefined;
  const value = Number.parseInt(raw, 10);
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

const apply = flag("--apply");
const explicitDryRun = flag("--dry-run");
if (apply && explicitDryRun) throw new Error("Use either --apply or --dry-run, not both");

const report = await importBelarusByCatalog({
  // Safety contract: this command is preview-only unless --apply is explicit.
  dryRun: !apply,
  fetchSources: !flag("--no-fetch"),
  limit: positiveIntFlag("--limit"),
  maxAutoUpdates: positiveIntFlag("--max-auto-updates"),
  maxAutoCreates: positiveIntFlag("--max-auto-creates"),
  allowLargeChange: flag("--allow-large-change"),
});

console.log(JSON.stringify(report, null, 2));
console.log(
  `[belarus-by] ${report.mode}: matched=${report.matched}, unchanged=${report.unchanged}, ` +
  `safe-updates=${report.plannedUpdates}, safe-creates=${report.plannedCreates}, needs-review=${report.needsReview.length}`,
);
if (report.safety.blocked) {
  console.error(`[belarus-by] SAFETY BLOCK: ${report.safety.reasons.join("; ")}`);
  process.exitCode = 2;
} else if (report.needsReview.length) {
  console.warn(`[belarus-by] needs review: ${report.needsReview.length}`);
  if (flag("--require-no-review")) process.exitCode = 3;
}
