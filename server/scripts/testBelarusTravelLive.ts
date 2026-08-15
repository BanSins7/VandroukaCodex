import "../src/env.js";
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import {
  BELARUS_TRAVEL_BASE_URL,
  BELARUS_TRAVEL_REUSE_NOTICE,
  fetchBelarusTravelText,
  hasBelarusTravelReuseNotice,
  parseBelarusTravelLandmark,
  type BelarusTravelCard,
} from "../src/catalog/belarusTravel.js";
import { probeCatalogPhotoFromUrl } from "../src/catalog/photos.js";

const TARGETS = [
  {
    label: "price-hours-contacts",
    url: "https://ru.belarus.travel/landmarks/istoricheskii-tcentr-mozyrskii-zamok",
    expect: { price: true, hours: true, contacts: true, duration: false, lodging: false, image: true },
  },
  {
    label: "duration",
    url: "https://ru.belarus.travel/landmarks/vodnyi-marshrut-nizove-islochi",
    expect: { price: false, hours: false, contacts: false, duration: true, lodging: false, image: false },
  },
  {
    label: "lodging-classification",
    url: "https://ru.belarus.travel/landmarks/gostinichno-restorannyi-kompleks-iubileinyi-bobruisk",
    expect: { price: false, hours: false, contacts: true, duration: false, lodging: true, image: true },
  },
  {
    label: "food-category",
    url: "https://ru.belarus.travel/landmarks/bar-izba-v-zadvorcah",
    expect: { price: false, hours: false, contacts: false, duration: false, lodging: false, image: true, category: "food" as const },
  },
] as const;

type ProbeResult = {
  label: string;
  url: string;
  ok: boolean;
  errors: string[];
  card?: BelarusTravelCard;
  photo?: {
    ok: boolean;
    path?: string;
    width?: number;
    height?: number;
    byteSize?: number;
    contentHash?: string;
    format?: string;
    error?: string;
  };
};

function assertField(condition: unknown, message: string, errors: string[]) {
  if (!condition) errors.push(message);
}

function yes(value: unknown): string {
  return value == null || value === "" ? "—" : String(value);
}

async function main() {
  const cacheDir = path.resolve(process.cwd(), ".cache", "belarus-travel-live-probe");
  await fs.rm(cacheDir, { recursive: true, force: true });
  await fs.mkdir(cacheDir, { recursive: true });

  const home = await fetchBelarusTravelText(new URL("/", BELARUS_TRAVEL_BASE_URL).toString(), { minDelayMs: 0 });
  const reuseNoticeFound = hasBelarusTravelReuseNotice(home);
  if (!reuseNoticeFound) {
    throw new Error(`Belarus.travel reuse notice missing; expected text similar to: ${BELARUS_TRAVEL_REUSE_NOTICE}`);
  }
  console.log("PASS live reuse notice / photo reuse gate");

  const results: ProbeResult[] = [];
  let downloaded = 0;

  for (const target of TARGETS) {
    const errors: string[] = [];
    try {
      const html = await fetchBelarusTravelText(target.url, { minDelayMs: 500 });
      const card = parseBelarusTravelLandmark(html, target.url);

      assertField(card.title.length >= 3, "title missing", errors);
      assertField(card.description.length >= 40, "description missing/too short", errors);
      assertField(card.address, "address missing", errors);
      assertField(card.region, "region missing", errors);
      // Belarus.travel does not expose a rubric link on every landmark page.
      // sourceCategory/sourceTags are provenance extras, not required user-facing fields.
      if (!card.sourceCategory && card.sourceTags.length === 0) {
        console.log(`     note=source rubric absent on source page; normalized category=${card.category}`);
      }
      if (target.expect.image) assertField(card.imageUrl, "image URL missing", errors);
      if (target.expect.price) {
        assertField(card.entryFee != null, "entryFee not parsed", errors);
        assertField(card.priceDetails, "priceDetails not parsed", errors);
      }
      if (target.expect.hours) assertField(card.workingHours, "workingHours not parsed", errors);
      if (target.expect.contacts) {
        assertField(card.contactWebsite || card.contactEmail || card.contactPhone, "object contacts not parsed", errors);
      }
      if (target.expect.duration) {
        assertField(card.durationDetails, "durationDetails not parsed", errors);
        assertField(card.durationMinutes != null, "durationMinutes not parsed", errors);
      }
      if (target.expect.lodging) assertField(card.objectKind === "lodging", `expected lodging, got ${card.objectKind}`, errors);
      if ("category" in target.expect && target.expect.category) {
        assertField(card.category === target.expect.category, `expected category=${target.expect.category}, got ${card.category}`, errors);
      }

      let photo: ProbeResult["photo"];
      if (target.expect.image && card.imageUrl && downloaded < 3) {
        try {
          const normalized = await probeCatalogPhotoFromUrl(card.imageUrl);
          const filePath = path.join(cacheDir, `${target.label}.webp`);
          await fs.writeFile(filePath, normalized.webp);
          const metadata = await sharp(filePath).metadata();
          assertField(metadata.format === "webp", `saved photo is not WebP (${metadata.format ?? "unknown"})`, errors);
          assertField((metadata.width ?? 0) > 0 && (metadata.height ?? 0) > 0, "saved photo dimensions invalid", errors);
          assertField(normalized.byteSize > 0, "saved photo is empty", errors);
          photo = {
            ok: true,
            path: filePath,
            width: normalized.width,
            height: normalized.height,
            byteSize: normalized.byteSize,
            contentHash: normalized.contentHash,
            format: metadata.format,
          };
          downloaded += 1;
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          errors.push(`photo pipeline failed: ${message}`);
          photo = { ok: false, error: message };
        }
      }

      const ok = errors.length === 0;
      results.push({ label: target.label, url: target.url, ok, errors, card, photo });
      console.log(`${ok ? "PASS" : "FAIL"} ${target.label}`);
      console.log(`     title=${card.title}`);
      console.log(`     category=${card.category} kind=${card.objectKind} city=${yes(card.city)} region=${yes(card.region)}`);
      console.log(`     price=${yes(card.entryFee)} details=${card.priceDetails ? "yes" : "no"} hours=${card.workingHours ? "yes" : "no"} duration=${yes(card.durationMinutes)}`);
      console.log(`     contacts=${[card.contactWebsite, card.contactEmail, card.contactPhone].filter(Boolean).length} image=${card.imageUrl ? "yes" : "no"}${photo?.ok ? ` downloaded=${photo.width}x${photo.height} ${photo.byteSize}B` : ""}`);
      for (const error of errors) console.log(`     ! ${error}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      results.push({ label: target.label, url: target.url, ok: false, errors: [message] });
      console.log(`FAIL ${target.label}: ${message}`);
    }
  }

  const reportPath = path.join(cacheDir, "report.json");
  await fs.writeFile(reportPath, `${JSON.stringify({
    generatedAt: new Date().toISOString(),
    source: BELARUS_TRAVEL_BASE_URL,
    reuseNoticeFound,
    downloadedPhotos: downloaded,
    results,
  }, null, 2)}\n`, "utf8");

  const failed = results.filter((item) => !item.ok);
  if (downloaded < 2) failed.push({ label: "photo-count", url: "", ok: false, errors: [`Only ${downloaded} live photos downloaded; expected >=2`] });

  console.log(`\n[live-probe] photos=${downloaded}/3 report=${reportPath}`);
  if (failed.length) {
    console.log(`[live-probe] FAILED ${failed.length} checks`);
    process.exitCode = 1;
  } else {
    console.log(`[live-probe] PASS ${results.length}/${results.length} live cards + photo pipeline`);
  }
}

main().catch((error) => {
  console.error("[live-probe] FATAL", error instanceof Error ? error.stack ?? error.message : error);
  process.exitCode = 1;
});
