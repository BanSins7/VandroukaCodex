import "../src/env.js";
import fs from "node:fs/promises";
import path from "node:path";
import {
  BELARUS_TRAVEL_BASE_URL,
  BELARUS_TRAVEL_REUSE_NOTICE,
  discoverBelarusTravelLandmarks,
  fetchBelarusTravelText,
  geocodeBelarusTravelCard,
  getBelarusTravelGeoapifyApiKey,
  hasBelarusTravelReuseNotice,
  parseBelarusTravelLandmark,
  stableBelarusTravelId,
  type BelarusTravelCard,
} from "../src/catalog/belarusTravel.js";
import { probeCatalogPhotoFromUrl } from "../src/catalog/photos.js";

type SnapshotStatus = "ready" | "needs-geocode" | "lodging" | "failed";
type SnapshotItem = {
  url: string;
  id?: string;
  status: SnapshotStatus;
  reason?: string;
  card?: BelarusTravelCard;
  localPhoto?: string | null;
  photoError?: string | null;
};

type Args = {
  limit: number | null;
  offset: number;
  concurrency: number;
  photos: boolean;
  geocode: boolean;
  baseUrl: string;
  outDir: string;
  minCoveragePercent: number;
  cleanOutDir: boolean;
  geoapifyMaxRequests: number;
};

function parseArgs(argv: string[]): Args {
  const value = (name: string) => argv.find((arg) => arg.startsWith(`${name}=`))?.slice(name.length + 1);
  const limitRaw = value("--limit");
  const offsetRaw = Number(value("--offset") ?? 0);
  const concurrencyRaw = Number(value("--concurrency") ?? 2);
  return {
    limit: limitRaw ? Math.max(1, Number.parseInt(limitRaw, 10)) : null,
    offset: Number.isFinite(offsetRaw) ? Math.max(0, Math.floor(offsetRaw)) : 0,
    concurrency: Number.isFinite(concurrencyRaw) ? Math.max(1, Math.min(4, Math.floor(concurrencyRaw))) : 2,
    photos: !argv.includes("--no-photos"),
    geocode: !argv.includes("--no-geocode"),
    baseUrl: value("--base-url") ?? BELARUS_TRAVEL_BASE_URL,
    outDir: value("--out") ?? path.resolve(process.cwd(), ".cache", "belarus-travel-snapshot"),
    minCoveragePercent: Math.max(0, Math.min(100, Number(value("--min-coverage") ?? 75))),
    cleanOutDir: argv.includes("--clean"),
    geoapifyMaxRequests: Math.max(1, Math.min(3, Math.floor(Number(value("--geoapify-max-requests") ?? 3)))),
  };
}

function has(value: unknown): boolean {
  return Array.isArray(value) ? value.length > 0 : value !== null && value !== undefined && value !== "";
}

async function writeJson(file: string, value: unknown) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const photosDir = path.join(args.outDir, "photos");
  if (args.cleanOutDir) await fs.rm(args.outDir, { recursive: true, force: true });
  await fs.mkdir(photosDir, { recursive: true });

  const geoapifyConfigured = Boolean(getBelarusTravelGeoapifyApiKey());
  if (args.geocode && !geoapifyConfigured) {
    throw new Error("Geoapify key is required for full snapshot geocoding. Configure GEOAPIFY_API_KEY or server/geoapify.local.key, or use --no-geocode.");
  }
  console.log(`[snapshot] source=${args.baseUrl} photos=${args.photos} geocode=${args.geocode ? "geoapify" : "disabled"} concurrency=${args.concurrency} minCoverage=${args.minCoveragePercent}% offset=${args.offset} limit=${args.limit ?? "all"} geoapifyMaxRequests=${args.geoapifyMaxRequests} clean=${args.cleanOutDir}`);
  const home = await fetchBelarusTravelText(new URL("/", args.baseUrl).toString(), { minDelayMs: 0 });
  const reuseNoticeFound = hasBelarusTravelReuseNotice(home);
  if (args.photos && !reuseNoticeFound) {
    throw new Error(`Reuse notice not found; expected text similar to: ${BELARUS_TRAVEL_REUSE_NOTICE}. Refusing to save source photos.`);
  }

  const discoveryLimit = args.limit == null ? undefined : args.offset + args.limit;
  const discovered = await discoverBelarusTravelLandmarks({
    baseUrl: args.baseUrl,
    limit: discoveryLimit,
    onProgress: (message) => console.log(`[snapshot] ${message}`),
  });
  const selectedUrls = discovered.urls.slice(args.offset, args.limit == null ? undefined : args.offset + args.limit);
  console.log(`[snapshot] discovered=${discovered.urls.length} selected=${selectedUrls.length} offset=${args.offset} via=${discovered.discovery} crawlDelay=${discovered.robots.crawlDelayMs}ms`);
  if (!selectedUrls.length) throw new Error("No landmark URLs selected after applying offset/limit");
  if (args.limit != null && selectedUrls.length !== args.limit) {
    throw new Error(`Requested ${args.limit} URLs at offset ${args.offset}, but only ${selectedUrls.length} are available.`);
  }

  const results: SnapshotItem[] = new Array(selectedUrls.length);
  let cursor = 0;
  let completed = 0;

  async function scrapeOne(url: string): Promise<SnapshotItem> {
    try {
      const html = await fetchBelarusTravelText(url, { minDelayMs: discovered.robots.crawlDelayMs });
      let card = parseBelarusTravelLandmark(html, url);
      if (args.geocode && card.objectKind !== "lodging") card = await geocodeBelarusTravelCard(card, { enabled: true, provider: "geoapify", maxGeoapifyRequests: args.geoapifyMaxRequests });
      const id = stableBelarusTravelId(url);
      let localPhoto: string | null = null;
      let photoError: string | null = null;

      if (args.photos && card.imageUrl && reuseNoticeFound) {
        try {
          const image = await probeCatalogPhotoFromUrl(card.imageUrl);
          const absolute = path.join(photosDir, `${id}.webp`);
          await fs.writeFile(absolute, image.webp);
          localPhoto = path.relative(args.outDir, absolute).replace(/\\/g, "/");
        } catch (error) {
          photoError = error instanceof Error ? error.message : String(error);
        }
      }

      const status: SnapshotStatus = card.objectKind === "lodging"
        ? "lodging"
        : card.latitude == null || card.longitude == null
          ? "needs-geocode"
          : "ready";
      return {
        url,
        id,
        status,
        reason: status === "needs-geocode" ? "coordinates-not-resolved" : status === "lodging" ? "lodging-owned-by-live-provider" : undefined,
        card,
        localPhoto,
        photoError,
      };
    } catch (error) {
      return { url, status: "failed", reason: error instanceof Error ? error.message : String(error) };
    }
  }

  async function worker() {
    while (true) {
      const index = cursor++;
      if (index >= selectedUrls.length) return;
      const result = await scrapeOne(selectedUrls[index]!);
      results[index] = result;
      completed += 1;
      const name = result.card?.title ?? result.url;
      const city = result.card?.city ?? "—";
      const photo = result.localPhoto ? "photo=ok" : result.card?.imageUrl ? `photo=${result.photoError ? "failed" : "not-saved"}` : "photo=none";
      console.log(`[snapshot] ${completed}/${selectedUrls.length} ${result.status.padEnd(13)} ${city} :: ${name} :: ${photo}`);
    }
  }

  await Promise.all(Array.from({ length: Math.min(args.concurrency, selectedUrls.length) }, () => worker()));

  const parsed = results.filter((item) => item.card);
  const cards = parsed.map((item) => item.card!);
  const counts = results.reduce<Record<string, number>>((acc, item) => {
    acc[item.status] = (acc[item.status] ?? 0) + 1;
    if (item.localPhoto) acc["photo:downloaded"] = (acc["photo:downloaded"] ?? 0) + 1;
    if (item.photoError) acc["photo:failed"] = (acc["photo:failed"] ?? 0) + 1;
    return acc;
  }, {});
  const fields = [
    "title", "description", "category", "sourceCategory", "address", "city", "region", "latitude", "longitude",
    "entryFee", "priceDetails", "workingHours", "durationMinutes", "durationDetails", "imageUrl",
    "contactWebsite", "contactEmail", "contactPhone", "sourceTags",
  ] as const;
  const completeness = Object.fromEntries(fields.map((field) => [field, cards.filter((card) => has(card[field])).length]));
  const attractionItems = results.filter((item) => item.card && item.card.objectKind !== "lodging");
  const readyAttractions = attractionItems.filter((item) => item.card!.latitude != null && item.card!.longitude != null).length;
  const coveragePercent = attractionItems.length ? Math.round((readyAttractions / attractionItems.length) * 1000) / 10 : 0;
  const qualityGatePassed = coveragePercent >= args.minCoveragePercent;
  const photoCandidates = results.filter((item) => Boolean(item.card?.imageUrl)).length;
  const photoDownloaded = results.filter((item) => Boolean(item.localPhoto)).length;
  const photoFailed = results.filter((item) => Boolean(item.photoError)).length;
  const photoSuccessPercent = photoCandidates ? Math.round((photoDownloaded / photoCandidates) * 1000) / 10 : 0;
  const byRegion: Record<string, number> = {};
  const byCity: Record<string, number> = {};
  for (const card of cards) {
    if (card.region) byRegion[card.region] = (byRegion[card.region] ?? 0) + 1;
    if (card.city) byCity[card.city] = (byCity[card.city] ?? 0) + 1;
  }

  const snapshot = {
    generatedAt: new Date().toISOString(),
    source: args.baseUrl,
    reuseNoticeFound,
    robots: discovered.robots,
    discovery: discovered.discovery,
    discovered: selectedUrls.length,
    selection: { offset: args.offset, limit: args.limit, discoveredBeforeSlice: discovered.urls.length },
    counts,
    completeness,
    quality: {
      attractions: attractionItems.length,
      readyAttractions,
      coveragePercent,
      minCoveragePercent: args.minCoveragePercent,
      qualityGatePassed,
      photoCandidates,
      photoDownloaded,
      photoFailed,
      photoSuccessPercent,
    },
    byRegion,
    byCity,
    results,
  };
  await writeJson(path.join(args.outDir, "places.json"), snapshot);
  await writeJson(path.join(args.outDir, "report.json"), {
    generatedAt: snapshot.generatedAt,
    source: snapshot.source,
    discovered: snapshot.discovered,
    counts,
    completeness,
    quality: snapshot.quality,
    byRegion,
    byCity,
  });

  console.log(`[snapshot] places=${path.join(args.outDir, "places.json")}`);
  console.log(`[snapshot] report=${path.join(args.outDir, "report.json")}`);
  console.log(`[snapshot] photos=${photosDir}`);
  console.log(`[snapshot] summary ${JSON.stringify(counts)}`);
  console.log(`[snapshot] quality ${JSON.stringify(snapshot.quality)}`);
  if (!qualityGatePassed) {
    console.log(`[snapshot] FAIL coverage ${coveragePercent}% < required ${args.minCoveragePercent}%; snapshot was saved, but it must NOT be imported.`);
    process.exitCode = 1;
  } else {
    console.log(`[snapshot] PASS coverage ${coveragePercent}% >= required ${args.minCoveragePercent}%.`);
  }
  console.log("[snapshot] PostgreSQL was NOT modified.");
}

main().catch((error) => {
  console.error("[snapshot] FATAL", error instanceof Error ? error.stack ?? error.message : error);
  process.exitCode = 1;
});
