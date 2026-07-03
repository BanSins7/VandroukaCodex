import { NextRequest, NextResponse } from "next/server";
import { getYandexTransportRoute, YandexTransportError } from "@/server/yandexTransport";

type TransportModeAlias = "train" | "bus" | "suburban" | "mixed" | "plane" | "flight";

function resolveTransportTypes(mode: string | null, explicit: string | null): string | null {
  if (explicit?.trim()) return explicit.trim();
  if (!mode) return null;
  const normalized = mode.trim().toLowerCase() as TransportModeAlias;
  if (normalized === "train") return "train";
  if (normalized === "bus") return "bus";
  if (normalized === "suburban") return "suburban";
  if (normalized === "plane" || normalized === "flight") return "plane";
  if (normalized === "mixed") return "train,bus,suburban";
  return null;
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);

  const from = searchParams.get("from") ?? searchParams.get("fromPointId");
  const to = searchParams.get("to") ?? searchParams.get("toPointId");
  const explicitTypes = searchParams.get("transportTypes") ?? searchParams.get("transportType");
  const mode = searchParams.get("mode");
  const transportTypes = resolveTransportTypes(mode, explicitTypes);

  if (!from?.trim() || !to?.trim()) {
    return NextResponse.json(
      {
        source: "yandex-rasp",
        error: "YANDEX_RASP_BAD_REQUEST",
        message: "Both from and to are required",
        options: [],
      },
      { status: 400 },
    );
  }

  try {
    const result = await getYandexTransportRoute({
      from,
      to,
      fromStationCode: searchParams.get("fromStationCode"),
      toStationCode: searchParams.get("toStationCode"),
      date: searchParams.get("date"),
      transportTypes,
      lang: searchParams.get("lang"),
    });

    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof YandexTransportError) {
      return NextResponse.json(
        { source: "yandex-rasp", error: error.code, message: error.message, options: [] },
        { status: error.status },
      );
    }

    return NextResponse.json(
      { source: "yandex-rasp", error: "YANDEX_RASP_UPSTREAM_ERROR", message: "Yandex transport request failed", options: [] },
      { status: 502 },
    );
  }
}
