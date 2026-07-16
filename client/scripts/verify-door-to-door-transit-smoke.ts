import { existsSync, readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { getYandexTransportRoute, YandexTransportError } from "../src/server/yandexTransport";
import { validateTransitRoute, type TransitRoute } from "../src/lib/transitRouteModel";

function loadEnvFile(path: string) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith("\"") && value.endsWith("\"")) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    process.env[key] ??= value;
  }
}

loadEnvFile(".env.local");

const date = "2026-07-20";
const mapsKey = process.env.NEXT_PUBLIC_YANDEX_MAPS_API_KEY?.trim() ?? "";
const raspKey = process.env.YANDEX_RASP_API_KEY?.trim() ?? "";
const cityTransitAvailable = Boolean(mapsKey && mapsKey !== raspKey);

const route: TransitRoute = {
  mode: "transit",
  source: "combined",
  status: "skipped",
  from: { name: "National Library of Belarus", coordinates: [53.9312, 27.6467] },
  to: { name: "Brest Fortress", coordinates: [52.0833, 23.7642] },
  segments: [],
  warnings: [],
};

if (!cityTransitAvailable) {
  route.warnings?.push("SKIPPED city transit: NEXT_PUBLIC_YANDEX_MAPS_API_KEY missing or equals YANDEX_RASP_API_KEY");
}

try {
  const rasp = await getYandexTransportRoute({
    from: "Minsk",
    to: "Brest",
    date,
    transportTypes: "train",
    lang: "ru_RU",
  });
  const first = rasp.options.find((option) => option.departureTime && option.arrivalTime) ?? rasp.options[0];
  if (first) {
    route.segments.push({
      mode: "train",
      source: "yandex-rasp",
      from: { name: first.fromTitle || rasp.from },
      to: { name: first.toTitle || rasp.to },
      departureTime: first.departureTime,
      arrivalTime: first.arrivalTime,
      durationMinutes: first.durationMinutes,
      routeNumber: first.number,
      routeName: first.title,
    });
  }
} catch (error) {
  route.warnings?.push(error instanceof YandexTransportError ? error.code : String(error));
}

route.status = cityTransitAvailable && route.segments.length >= 3 ? "confirmed" : route.segments.length > 0 ? "skipped" : "unavailable";
const validationErrors = route.segments.length > 0 ? validateTransitRoute(route) : ["no confirmed segments"];
if (route.status === "skipped") {
  const missingOnly = validationErrors.filter((error) => !/concrete segments|routeNumber|routeName/.test(error));
  if (missingOnly.length > 0) route.warnings?.push(...missingOnly);
}

const artifactsDir = resolve("..", "qa", "artifacts", `door-to-door-transit-${new Date().toISOString().replace(/[:.]/g, "-")}`);
mkdirSync(artifactsDir, { recursive: true });
writeFileSync(resolve(artifactsDir, "door-to-door.json"), JSON.stringify({ date, route, validationErrors }, null, 2), "utf8");

console.log(`${route.status.toUpperCase()} door-to-door: ${route.segments.map((segment) => `${segment.mode}:${segment.routeName ?? segment.routeNumber ?? segment.source}`).join(" -> ") || "no-segments"}`);
console.log(`Artifacts: ${artifactsDir}`);

if (route.status === "unavailable") process.exit(1);
