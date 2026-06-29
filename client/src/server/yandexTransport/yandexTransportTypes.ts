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
};

export type YandexStationsListResponse = {
  countries?: Array<{
    title?: string;
    regions?: Array<{
      title?: string;
      settlements?: Array<{
        title?: string;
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
