import { getCached, setCached } from "./yandexTransportCache";
import {
  YandexSearchResponse,
  YandexStationsListResponse,
  YandexTransportError,
} from "./yandexTransportTypes";

const YANDEX_RASP_BASE_URL = "https://api.rasp.yandex.net/v3.0";
const DEFAULT_TIMEOUT_MS = 10000;

type RequestParams = Record<string, string | number | boolean | null | undefined>;

function apiKey(): string {
  const key = process.env.YANDEX_RASP_API_KEY?.trim();
  if (!key) {
    throw new YandexTransportError(
      "YANDEX_RASP_API_KEY_NOT_CONFIGURED",
      "YANDEX_RASP_API_KEY is not configured",
      503
    );
  }
  return key;
}

async function requestYandex<T>(
  path: string,
  params: RequestParams,
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<T> {
  const url = new URL(`${YANDEX_RASP_BASE_URL}${path}`);
  url.searchParams.set("apikey", apiKey());
  url.searchParams.set("format", "json");
  Object.entries(params).forEach(([key, value]) => {
    if (value !== null && value !== undefined && value !== "") {
      url.searchParams.set(key, String(value));
    }
  });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      if (response.status === 404) {
        throw new YandexTransportError(
          "YANDEX_ROUTE_NOT_FOUND",
          "No public transport options found",
          404
        );
      }
      const status = response.status === 400 ? 400 : 502;
      throw new YandexTransportError(
        response.status === 400 ? "YANDEX_RASP_BAD_REQUEST" : "YANDEX_RASP_UPSTREAM_ERROR",
        `Yandex Rasp API returned ${response.status}`,
        status
      );
    }
    return (await response.json()) as T;
  } catch (error) {
    if (error instanceof YandexTransportError) throw error;
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new YandexTransportError("YANDEX_RASP_TIMEOUT", "Yandex Rasp API timeout", 504);
    }
    throw new YandexTransportError("YANDEX_RASP_UPSTREAM_ERROR", "Yandex Rasp API request failed", 502);
  } finally {
    clearTimeout(timeout);
  }
}

export async function searchYandexSegments(params: RequestParams): Promise<YandexSearchResponse> {
  const cacheKey = `segments:${JSON.stringify(params)}`;
  const cached = getCached<YandexSearchResponse>(cacheKey);
  if (cached) return cached;

  const data = await requestYandex<YandexSearchResponse>("/search/", params);
  return setCached(cacheKey, data, 5 * 60 * 1000);
}

export async function getYandexStationsList(lang: string): Promise<YandexStationsListResponse> {
  const cacheKey = `stations:${lang}`;
  const cached = getCached<YandexStationsListResponse>(cacheKey);
  if (cached) return cached;

  const data = await requestYandex<YandexStationsListResponse>(
    "/stations_list/",
    { lang },
    20000
  );
  return setCached(cacheKey, data, 24 * 60 * 60 * 1000);
}
