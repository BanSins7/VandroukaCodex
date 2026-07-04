export type YandexTransportType = "train" | "bus" | "flight" | "suburban" | "unknown";

export type YandexStationSearchItem = {
  code: string;
  title: string;
  settlementTitle: string | null;
  regionTitle: string | null;
  countryTitle: string | null;
  transportType: YandexTransportType;
};

export type NormalizedYandexTransportOption = {
  id: string;
  transportType: YandexTransportType;
  title: string;
  fromTitle: string;
  toTitle: string;
  departureTime: string | null;
  arrivalTime: string | null;
  durationMinutes: number;
  price: number | null;
  currency: "BYN";
  carrier: string | null;
  number: string | null;
  sourceUrl: string | null;
  canBookDirectly: false;
  actionLabel: "Open schedule";
  /** True when the option is an interval/route (Yandex `interval_segments`). */
  hasTransfers: boolean;
};

export type NormalizedYandexRouteResponse = {
  source: "yandex-rasp";
  from: string;
  to: string;
  date: string;
  options: NormalizedYandexTransportOption[];
};

export type YandexTransportErrorCode =
  | "YANDEX_RASP_API_KEY_NOT_CONFIGURED"
  | "YANDEX_STATION_NOT_FOUND"
  | "YANDEX_ROUTE_NOT_FOUND"
  | "YANDEX_RASP_TIMEOUT"
  | "YANDEX_RASP_BAD_REQUEST"
  | "YANDEX_RASP_UPSTREAM_ERROR";

export class YandexTransportError extends Error {
  constructor(
    public code: YandexTransportErrorCode,
    message: string,
    public status = 502
  ) {
    super(message);
    this.name = "YandexTransportError";
  }
}

export type YandexSearchSegment = {
  thread?: {
    uid?: string;
    title?: string;
    number?: string;
    short_title?: string;
    transport_type?: string;
    carrier?: {
      title?: string;
    };
  };
  from?: {
    title?: string;
  };
  to?: {
    title?: string;
  };
  departure?: string;
  arrival?: string;
  duration?: number;
  has_transfers?: boolean;
  details?: Array<{
    title?: string;
  }>;
  tickets_info?: {
    places?: Array<{
      price?: {
        whole?: number;
        cents?: number;
      };
      currency?: string;
    }>;
  };
};

export type YandexSearchResponse = {
  search?: {
    from?: {
      title?: string;
    };
    to?: {
      title?: string;
    };
    date?: string;
  };
  segments?: YandexSearchSegment[];
  /** Interval routes (no fixed schedule — runs approximately every N min). */
  interval_segments?: YandexSearchSegment[];
};

export type YandexStationsListResponse = {
  countries?: Array<{
    title?: string;
    regions?: Array<{
      title?: string;
      settlements?: Array<{
        title?: string;
        /** Settlement-level city code (format `c###`, e.g. `c157` for Minsk)
         * — present in the live Yandex stations_list response (verified
         * 2026-07-04 from a 34 MB raw response). Use this as `from`/`to`
         * for Yandex `/v3.0/search/` to search all city stations. */
        codes?: {
          yandex?: string;
          /** Yandex settlement code alias (same shape as `yandex` in
           * practice, but stations_list may ship both). */
          yandex_code?: string;
        };
        stations?: Array<{
          title?: string;
          transport_type?: string;
          codes?: {
            yandex?: string;
          };
        }>;
      }>;
    }>;
  }>;
};
