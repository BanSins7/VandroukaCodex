import "../src/env.js";
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { stableBelarusTravelId, type BelarusTravelCard } from "../src/catalog/belarusTravel.js";
import { probeCatalogPhotoFromUrl } from "../src/catalog/photos.js";

type PriorResult = {
  url: string;
  card?: BelarusTravelCard;
};

type PriorReport = {
  results?: PriorResult[];
};

function argValue(name: string): string | null {
  return process.argv.slice(2).find((arg) => arg.startsWith(`${name}=`))?.slice(name.length + 1) ?? null;
}

function pct(a: number, b: number): number {
  return b > 0 ? Math.round((a / b) * 1000) / 10 : 0;
}

async function main() {
  const input = path.resolve(process.cwd(), argValue("--report") ?? ".cache/belarus-travel-import-report.json");
  const outDir = path.resolve(process.cwd(), argValue("--out") ?? ".cache/belarus-travel-photo-test");
  const limitRaw = Number(argValue("--limit") ?? 20);
  const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(50, Math.floor(limitRaw))) : 20;
  const concurrencyRaw = Number(argValue("--concurrency") ?? 2);
  const concurrency = Number.isFinite(concurrencyRaw) ? Math.max(1, Math.min(4, Math.floor(concurrencyRaw))) : 2;

  const report = JSON.parse(await fs.readFile(input, "utf8")) as PriorReport;
  const rows = (report.results ?? []).filter((row) => row.card).slice(0, limit);
  if (!rows.length) throw new Error(`No parsed cards found in ${input}`);

  await fs.rm(outDir, { recursive: true, force: true });
  await fs.mkdir(outDir, { recursive: true });

  const candidates = rows.filter((row) => Boolean(row.card?.imageUrl));
  const missingImageUrl = rows.length - candidates.length;
  console.log(`[photo-test] input=${input}`);
  console.log(`[photo-test] cards=${rows.length} image-urls=${candidates.length} missing-image-url=${missingImageUrl} concurrency=${concurrency}`);
  console.log("[photo-test] No PostgreSQL writes. Images are downloaded through the real SSRF/size/Sharp/WebP importer pipeline.");

  type Result = {
    url: string;
    title: string;
    sourceImageUrl: string;
    ok: boolean;
    output?: string;
    width?: number;
    height?: number;
    byteSize?: number;
    format?: string;
    error?: string;
  };
  const results: Result[] = new Array(candidates.length);
  let cursor = 0;
  let completed = 0;

  async function worker() {
    while (true) {
      const index = cursor++;
      if (index >= candidates.length) return;
      const row = candidates[index]!;
      const card = row.card!;
      const sourceImageUrl = card.imageUrl!;
      const id = stableBelarusTravelId(row.url);
      const output = path.join(outDir, `${id}.webp`);
      let result: Result;
      try {
        const normalized = await probeCatalogPhotoFromUrl(sourceImageUrl);
        await fs.writeFile(output, normalized.webp);
        const metadata = await sharp(output).metadata();
        if (metadata.format !== "webp") throw new Error(`normalized format=${metadata.format ?? "unknown"}, expected webp`);
        if ((metadata.width ?? 0) <= 0 || (metadata.height ?? 0) <= 0 || normalized.byteSize <= 0) {
          throw new Error("normalized image has invalid dimensions/size");
        }
        result = {
          url: row.url,
          title: card.title,
          sourceImageUrl,
          ok: true,
          output,
          width: normalized.width,
          height: normalized.height,
          byteSize: normalized.byteSize,
          format: metadata.format,
        };
      } catch (error) {
        result = {
          url: row.url,
          title: card.title,
          sourceImageUrl,
          ok: false,
          error: error instanceof Error ? error.message : String(error),
        };
      }
      results[index] = result;
      completed += 1;
      console.log(`[photo-test] ${completed}/${candidates.length} ${result.ok ? "PASS" : "FAIL"} ${card.title}${result.ok ? ` :: ${result.width}x${result.height} ${result.byteSize}B` : ` :: ${result.error}`}`);
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, Math.max(1, candidates.length)) }, () => worker()));

  const downloaded = results.filter((row) => row?.ok).length;
  const failed = results.filter((row) => row && !row.ok).length;
  const successPercent = pct(downloaded, candidates.length);
  const summary = {
    generatedAt: new Date().toISOString(),
    sourceReport: input,
    cardsChecked: rows.length,
    imageUrls: candidates.length,
    missingImageUrl,
    downloaded,
    failed,
    successPercent,
  };
  const reportPath = path.join(outDir, "report.json");
  await fs.writeFile(reportPath, `${JSON.stringify({ summary, results }, null, 2)}\n`, "utf8");

  console.log(`\n[photo-test] summary ${JSON.stringify(summary)}`);
  console.log(`[photo-test] report=${reportPath}`);
  console.log(`[photo-test] files=${outDir}`);

  // Source-specific missing/broken photos are allowed. The live probe that follows is the hard
  // pipeline gate. This batch check fails only if the real pipeline cannot save any image at all.
  if (candidates.length === 0 || downloaded === 0) {
    console.log("[photo-test] FAIL no source photo could be downloaded/normalized.");
    process.exitCode = 1;
  } else {
    console.log(`[photo-test] PASS real photo pipeline works (${downloaded}/${candidates.length}); source-specific failures remain visible in the report.`);
  }
  console.log("[photo-test] PostgreSQL was NOT modified.");
}

main().catch((error) => {
  console.error("[photo-test] FATAL", error instanceof Error ? error.stack ?? error.message : error);
  process.exitCode = 1;
});
