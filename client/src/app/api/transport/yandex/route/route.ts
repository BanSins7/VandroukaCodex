import { NextRequest, NextResponse } from "next/server";
import { getYandexTransportRoute, YandexTransportError } from "@/server/yandexTransport";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);

  try {
    const result = await getYandexTransportRoute({
      from: searchParams.get("from"),
      to: searchParams.get("to"),
      fromStationCode: searchParams.get("fromStationCode"),
      toStationCode: searchParams.get("toStationCode"),
      date: searchParams.get("date"),
      transportTypes: searchParams.get("transportTypes") ?? searchParams.get("transportType"),
      lang: searchParams.get("lang"),
    });

    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof YandexTransportError) {
      return NextResponse.json(
        { source: "yandex-rasp", error: error.code, message: error.message, options: [] },
        { status: error.status }
      );
    }

    return NextResponse.json(
      { source: "yandex-rasp", error: "YANDEX_RASP_UPSTREAM_ERROR", message: "Yandex transport request failed", options: [] },
      { status: 502 }
    );
  }
}
