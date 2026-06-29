import { NextRequest, NextResponse } from "next/server";
import { searchYandexStations, YandexTransportError } from "@/server/yandexTransport";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const query = searchParams.get("q")?.trim() ?? "";
  const lang = searchParams.get("lang") ?? "ru_RU";

  try {
    const stations = await searchYandexStations(query, lang);
    return NextResponse.json({ source: "yandex-rasp", stations });
  } catch (error) {
    if (error instanceof YandexTransportError) {
      return NextResponse.json(
        { source: "yandex-rasp", error: error.code, message: error.message, stations: [] },
        { status: error.status }
      );
    }

    return NextResponse.json(
      { source: "yandex-rasp", error: "YANDEX_RASP_UPSTREAM_ERROR", message: "Yandex station search failed", stations: [] },
      { status: 502 }
    );
  }
}
