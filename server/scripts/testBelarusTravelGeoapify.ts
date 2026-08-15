import "../src/env.js";
import fs from "node:fs/promises";
import path from "node:path";
import { type BelarusTravelCard } from "../src/catalog/belarusTravel.js";

type PriorResult = {
  url: string;
  status?: string;
  reason?: string;
  card?: BelarusTravelCard;
};

type PriorReport = {
  generatedAt?: string;
  discovered?: number;
  results?: PriorResult[];
};

function argValue(name: string): string | null {
  return process.argv.slice(2).find((arg) => arg.startsWith(`${name}=`))?.slice(name.length + 1) ?? null;
}

async function main() {
  const reportPath = path.resolve(process.cwd(), argValue("--report") ?? ".cache/belarus-travel-import-report.json");
  const outPath = path.resolve(process.cwd(), argValue("--out") ?? ".cache/belarus-travel-geoapify-test.json");
  const report = JSON.parse(await fs.readFile(reportPath, "utf8")) as PriorReport;
  const source = Array.isArray(report.results) ? report.results : [];
  if (!source.length) throw new Error(`No results found in ${reportPath}`);

  const attractionRows = source.filter((row) => row.card && row.card.objectKind !== "lodging");
  const lodging = source.filter((row) => row.card?.objectKind === "lodging").length;
  const alreadyReady = attractionRows.filter((row) => row.card!.latitude != null && row.card!.longitude != null).length;
  const unresolved = attractionRows.filter((row) => row.card!.latitude == null || row.card!.longitude == null);

  console.log(`[geoapify] input=${reportPath}`);
  console.log(`[geoapify] cards=${source.length} attractions=${attractionRows.length} ready-before=${alreadyReady} unresolved=${unresolved.length} lodging=${lodging}`);
  console.log("[geoapify] No PostgreSQL writes. The preceding dry-run already used Geoapify; this step gates coverage and reports unresolved addresses.");

  const minCoveragePercent = Number(argValue("--min-coverage") ?? "75");
  const coverageBefore = attractionRows.length ? Math.round((alreadyReady / attractionRows.length) * 1000) / 10 : 0;

  // The dry-run immediately before this command already used Geoapify. Re-sending the same
  // unresolved addresses only burns credits and cannot improve deterministic results, so this
  // step is a coverage gate + diagnostics report.
  const unresolvedRows = unresolved.map((row) => ({
    url: row.url,
    title: row.card!.title,
    address: row.card!.address,
    city: row.card!.city,
    region: row.card!.region,
    reason: row.reason ?? "coordinates-not-resolved",
  }));
  for (let index = 0; index < unresolvedRows.length; index += 1) {
    const row = unresolvedRows[index]!;
    console.log(`[geoapify] unresolved ${index + 1}/${unresolvedRows.length} ${row.city ?? "—"} :: ${row.title} :: ${row.address ?? "no-address"}`);
  }

  const summary = {
    generatedAt: new Date().toISOString(),
    sourceReport: reportPath,
    totalCards: source.length,
    attractions: attractionRows.length,
    lodging,
    readyAfterGeoapify: alreadyReady,
    unresolvedAfterGeoapify: unresolved.length,
    coveragePercent: coverageBefore,
    minCoveragePercent,
  };
  await fs.mkdir(path.dirname(outPath), { recursive: true });
  await fs.writeFile(outPath, `${JSON.stringify({ summary, unresolved: unresolvedRows }, null, 2)}\n`, "utf8");

  console.log(`\n[geoapify] summary ${JSON.stringify(summary)}`);
  if (coverageBefore < minCoveragePercent) {
    console.log(`[geoapify] FAIL coverage ${coverageBefore}% < required ${minCoveragePercent}%; full scrape will NOT start.`);
    process.exitCode = 1;
  } else {
    console.log(`[geoapify] PASS coverage ${coverageBefore}% >= required ${minCoveragePercent}%.`);
  }
  console.log(`[geoapify] report=${outPath}`);
  console.log("[geoapify] PostgreSQL was NOT modified.");
}

main().catch((error) => {
  console.error("[geoapify] FATAL", error instanceof Error ? error.stack ?? error.message : error);
  process.exitCode = 1;
});
