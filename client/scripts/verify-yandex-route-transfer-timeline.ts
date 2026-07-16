import { existsSync, readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { getYandexTransportRoute, YandexTransportError } from "../src/server/yandexTransport";

type ProbeStatus = "confirmed" | "unavailable" | "blocked";

type ProbeResult = {
  name: string;
  from: string;
  to: string;
  transportTypes: string;
  status: ProbeStatus;
  reason?: string;
  option?: {
    transportType: string;
    title: string;
    number: string | null;
    fromTitle: string;
    toTitle: string;
    departureTime: string | null;
    arrivalTime: string | null;
    durationMinutes: number;
    carrier: string | null;
  };
};

function loadEnvFile(path: string) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith("\"") && value.endsWith("\"")) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    process.env[key] ??= value;
  }
}

function firstDatedOption(options: ProbeResult["option"][]) {
  return options.find((option) => option?.departureTime && option.arrivalTime) ?? options[0] ?? null;
}

async function probe(name: string, from: string, to: string, transportTypes: string, date: string): Promise<ProbeResult> {
  try {
    const route = await getYandexTransportRoute({
      from,
      to,
      date,
      transportTypes,
      lang: "ru_RU",
    });
    const option = firstDatedOption(route.options.map((item) => ({
      transportType: item.transportType,
      title: item.title,
      number: item.number,
      fromTitle: item.fromTitle,
      toTitle: item.toTitle,
      departureTime: item.departureTime,
      arrivalTime: item.arrivalTime,
      durationMinutes: item.durationMinutes,
      carrier: item.carrier,
    })));
    return option
      ? { name, from, to, transportTypes, status: "confirmed", option }
      : { name, from, to, transportTypes, status: "unavailable", reason: "no-options" };
  } catch (error) {
    if (error instanceof YandexTransportError) {
      const status: ProbeStatus = error.code === "YANDEX_ROUTE_NOT_FOUND" || error.code === "YANDEX_STATION_NOT_FOUND"
        ? "unavailable"
        : "blocked";
      return { name, from, to, transportTypes, status, reason: error.code };
    }
    return {
      name,
      from,
      to,
      transportTypes,
      status: "blocked",
      reason: error instanceof Error ? error.message : String(error),
    };
  }
}

function assertRealMode(result: ProbeResult) {
  if (result.status !== "confirmed") return;
  const mode = result.option?.transportType;
  if (!mode || !["train", "bus", "suburban"].includes(mode)) {
    throw new Error(`${result.name}: invalid source transportType ${mode ?? "null"}`);
  }
}

function assertChronology(first: ProbeResult, second: ProbeResult) {
  if (first.status !== "confirmed" || second.status !== "confirmed") return "not-checkable";
  const firstArrival = first.option?.arrivalTime ? Date.parse(first.option.arrivalTime) : Number.NaN;
  const secondDeparture = second.option?.departureTime ? Date.parse(second.option.departureTime) : Number.NaN;
  if (!Number.isFinite(firstArrival) || !Number.isFinite(secondDeparture)) return "missing-time";
  if (secondDeparture < firstArrival) {
    throw new Error(`${first.name} -> ${second.name}: transfer departs before arrival`);
  }
  return "ok";
}

loadEnvFile(".env.local");

const date = "2026-07-20";
const probes = [
  await probe("positive Minsk->Brest", "Minsk", "Brest", "train,bus,suburban", date),
  await probe("direct Minsk->Mir", "Minsk", "Mir", "bus,suburban,train", date),
  await probe("hub Minsk->Baranovichi", "Minsk", "Baranovichi", "train,suburban", date),
  await probe("hub Baranovichi->Mir", "Baranovichi", "Mir", "bus", date),
  await probe("hub Minsk->Novogrudok", "Minsk", "Novogrudok", "bus", date),
  await probe("hub Novogrudok->Mir", "Novogrudok", "Mir", "bus", date),
  await probe("hub Minsk->Korelichi", "Minsk", "Korelichi", "bus", date),
  await probe("hub Korelichi->Mir", "Korelichi", "Mir", "bus", date),
  await probe("tour Minsk->Nesvizh", "Minsk", "Nesvizh", "bus,suburban,train", date),
  await probe("tour Nesvizh->Mir", "Nesvizh", "Mir", "bus", date),
  await probe("tour Mir->Minsk", "Mir", "Minsk", "bus,suburban,train", date),
];

for (const result of probes) assertRealMode(result);

const transferChecks = [
  {
    name: "Minsk->Baranovichi->Mir",
    status: assertChronology(probes[2], probes[3]),
  },
  {
    name: "Minsk->Novogrudok->Mir",
    status: assertChronology(probes[4], probes[5]),
  },
  {
    name: "Minsk->Korelichi->Mir",
    status: assertChronology(probes[6], probes[7]),
  },
  {
    name: "Minsk->Nesvizh->Mir->Minsk",
    status: [assertChronology(probes[8], probes[9]), assertChronology(probes[9], probes[10])].join(","),
  },
];

const artifactsDir = resolve("..", "qa", "artifacts", `yandex-rasp-transfer-${new Date().toISOString().replace(/[:.]/g, "-")}`);
mkdirSync(artifactsDir, { recursive: true });
writeFileSync(resolve(artifactsDir, "rasp-transfer.json"), JSON.stringify({ date, probes, transferChecks }, null, 2), "utf8");

let failures = 0;
for (const result of probes) {
  const evidence = result.option
    ? `${result.option.transportType} ${result.option.title} ${result.option.departureTime ?? "no-dep"} -> ${result.option.arrivalTime ?? "no-arr"}`
    : result.reason;
  console.log(`${result.status.toUpperCase()} ${result.name}: ${evidence}`);
  if (result.status === "blocked") failures += 1;
}
for (const check of transferChecks) {
  console.log(`TRANSFER ${check.name}: ${check.status}`);
}
console.log(`Artifacts: ${artifactsDir}`);

const positive = probes[0];
if (positive.status !== "confirmed") {
  console.error("Expected positive Minsk->Brest route to confirm Yandex Rasp availability");
  failures += 1;
}

if (failures > 0) process.exit(1);
