import { getYandexTransportRoute } from "./index";
import type { NormalizedYandexRouteResponse } from "./yandexTransportTypes";

export type TransitSearchInput = {
  from?: string | null;
  to?: string | null;
  fromStationCode?: string | null;
  toStationCode?: string | null;
  date?: string | null;
  transportTypes?: string | null;
  lang?: string | null;
};

export type TransitSearchResult = NormalizedYandexRouteResponse;

export interface IntercityTransitProvider {
  readonly id: string;
  searchRoutes(input: TransitSearchInput): Promise<TransitSearchResult>;
}

export const yandexRaspTransitProvider: IntercityTransitProvider = {
  id: "yandex-rasp",
  searchRoutes: getYandexTransportRoute,
};
