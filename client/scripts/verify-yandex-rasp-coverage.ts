import { existsSync, readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { getYandexTransportRoute, searchYandexStations, YandexTransportError } from "../src/server/yandexTransport";
import type { YandexTransportType } from "../src/server/yandexTransport/yandexTransportTypes";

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

const pairs = [
  ["Minsk", "Mir"],
  ["Minsk", "Nesvizh"],
  ["Nesvizh", "Mir"],
  ["Mir", "Minsk"],
] as const;
const dates = ["2026-07-20", "2026-07-21", "2026-07-27"];

type CoverageAttempt = {
  date: string;
  variant: string;
  status: string;
  option?: {
    transportType: YandexTransportType;
    title: string;
    fromTitle: string;
    toTitle: string;
    departureTime: string | null;
    arrivalTime: string | null;
  } | null;
};

type CoverageResult = {
  pair: string;
  fromStations: Array<{ code: string; title: string; transportType: YandexTransportType }>;
  toStations: Array<{ code: string; title: string; transportType: YandexTransportType }>;
  attempts: CoverageAttempt[];
  conclusion: "covered-by-yandex-rasp" | "not-covered-by-yandex-rasp";
};

const results: CoverageResult[] = [];
for (const [from, to] of pairs) {
  const fromStations = await searchYandexStations(from, "ru_RU");
  const toStations = await searchYandexStations(to, "ru_RU");
  const attempts: CoverageAttempt[] = [];
  for (const date of dates) {
    for (const variant of [
      { label: "settlement", fromStationCode: null, toStationCode: null },
      { label: "top-station", fromStationCode: fromStations[0]?.code ?? null, toStationCode: toStations[0]?.code ?? null },
    ]) {
      try {
        const route = await getYandexTransportRoute({
          from,
          to,
          fromStationCode: variant.fromStationCode,
          toStationCode: variant.toStationCode,
          date,
          transportTypes: "bus,suburban,train",
          lang: "ru_RU",
        });
        attempts.push({
          date,
          variant: variant.label,
          status: "confirmed",
          option: route.options[0]
            ? {
              transportType: route.options[0].transportType,
              title: route.options[0].title,
              fromTitle: route.options[0].fromTitle,
              toTitle: route.options[0].toTitle,
              departureTime: route.options[0].departureTime,
              arrivalTime: route.options[0].arrivalTime,
            }
            : null,
        });
      } catch (error) {
        attempts.push({
          date,
          variant: variant.label,
          status: error instanceof YandexTransportError ? error.code : "ERROR",
        });
      }
    }
  }
  results.push({
    pair: `${from}->${to}`,
    fromStations: fromStations.slice(0, 5).map((station) => ({ code: station.code, title: station.title, transportType: station.transportType })),
    toStations: toStations.slice(0, 5).map((station) => ({ code: station.code, title: station.title, transportType: station.transportType })),
    attempts,
    conclusion: attempts.some((attempt) => attempt.status === "confirmed") ? "covered-by-yandex-rasp" : "not-covered-by-yandex-rasp",
  });
}

const artifactsDir = resolve("..", "qa", "artifacts", `yandex-rasp-coverage-${new Date().toISOString().replace(/[:.]/g, "-")}`);
mkdirSync(artifactsDir, { recursive: true });
writeFileSync(resolve(artifactsDir, "coverage.json"), JSON.stringify({ dates, results }, null, 2), "utf8");

for (const result of results) {
  console.log(`${result.conclusion.toUpperCase()} ${result.pair}`);
}
console.log(`Artifacts: ${artifactsDir}`);
