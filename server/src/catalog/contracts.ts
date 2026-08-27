import { isIP } from "node:net";

export const CATALOG_CONTENT_STATUSES = [
  "draft",
  "pending",
  "published",
  "rejected",
  "archived",
] as const;

export type CatalogContentStatus = (typeof CATALOG_CONTENT_STATUSES)[number];
export type CatalogCategory = "culture" | "food" | "nature" | "entertainment";
export type UnknownPricePolicy = "include" | "exclude" | "only";

export const CATALOG_THEME_TAGS = [
  "sightseeing",
  "unesco-world-heritage",
  "unesco-tentative",
  "unesco-intangible",
  "eco-tourism",
  "religious-tourism",
  "ethno-tourism",
  "military-history",
  "gastronomic-tourism",
  "active-tourism",
  "agritourism",
  "event-tourism",
  "educational-tourism",
  "business-tourism",
  "industrial-tourism",
  "hunting-tourism",
  "national-park",
  "nature-reserve",
  "zakaznik",
  "ramsar",
  "biosphere",
  "lodging",
] as const;

export type CatalogThemeTag = (typeof CATALOG_THEME_TAGS)[number];

export const UNESCO_STATUSES = ["world-heritage", "tentative", "intangible"] as const;
export type UnescoStatus = (typeof UNESCO_STATUSES)[number];

export const PROTECTED_AREA_TAGS = [
  "national-park",
  "nature-reserve",
  "zakaznik",
  "ramsar",
  "biosphere",
] as const;
export type ProtectedAreaTag = (typeof PROTECTED_AREA_TAGS)[number];

const THEME_TAG_SET = new Set<string>(CATALOG_THEME_TAGS);
const PROTECTED_AREA_TAG_SET = new Set<string>(PROTECTED_AREA_TAGS);
const UNESCO_STATUS_SET = new Set<string>(UNESCO_STATUSES);

function normalizeTag(value: string): string {
  return value.trim().toLowerCase().replace(/[ _]+/g, "-");
}

export function normalizeCatalogThemeTags(values: readonly string[] | null | undefined): CatalogThemeTag[] {
  return [...new Set((values ?? []).map(normalizeTag).filter((value) => THEME_TAG_SET.has(value)))] as CatalogThemeTag[];
}

export function normalizeProtectedAreaTags(values: readonly string[] | null | undefined): ProtectedAreaTag[] {
  return [...new Set((values ?? []).map(normalizeTag).filter((value) => PROTECTED_AREA_TAG_SET.has(value)))] as ProtectedAreaTag[];
}

export function normalizeUnescoStatus(value: string | null | undefined): UnescoStatus | null {
  const normalized = value ? normalizeTag(value) : "";
  return UNESCO_STATUS_SET.has(normalized) ? normalized as UnescoStatus : null;
}

export const LEGACY_CATEGORY_GROUPS: Record<CatalogCategory, readonly string[]> = {
  culture: [
    "culture",
    "castle",
    "church",
    "estate",
    "fortress",
    "industrial",
    "memorial",
    "museum",
    "palace",
    "interactive-museum",
    "beverage-museum",
    "children-railway",
  ],
  food: [
    "food",
    "restaurant",
    "cafe",
    "market",
    "farm-tasting",
    "food-workshop",
    "food-production-tour",
    "beverage-production-tour",
  ],
  nature: ["nature", "park", "reserve", "lake", "forest", "trail", "active-recreation"],
  entertainment: [
    "entertainment",
    "theatre",
    "circus",
    "zoo",
    "water-park",
    "karting",
    "active-recreation",
  ],
};

export function normalizeCatalogCategory(value: string): CatalogCategory {
  const normalized = value.trim().toLowerCase();
  if (LEGACY_CATEGORY_GROUPS.food.includes(normalized)) return "food";
  if (LEGACY_CATEGORY_GROUPS.entertainment.includes(normalized)) return "entertainment";
  if (LEGACY_CATEGORY_GROUPS.nature.includes(normalized)) return "nature";
  return "culture";
}

export function catalogContentIsPublic(input: {
  isActive: boolean;
  contentStatus: CatalogContentStatus;
}): boolean {
  return input.isActive && input.contentStatus === "published";
}

function parsePriceBound(value: unknown, label: string): number | null {
  if (value == null || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(String(value));
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1_000_000) {
    throw new Error(`${label} must be between 0 and 1000000`);
  }
  return Math.round(parsed * 100) / 100;
}

export function parseCatalogPriceQuery(input: {
  minPrice?: unknown;
  maxPrice?: unknown;
  unknownPrice?: unknown;
}): { minPrice: number | null; maxPrice: number | null; unknownPrice: UnknownPricePolicy } {
  const minPrice = parsePriceBound(input.minPrice, "minPrice");
  const maxPrice = parsePriceBound(input.maxPrice, "maxPrice");
  if (minPrice != null && maxPrice != null && minPrice > maxPrice) {
    throw new Error("minPrice must not exceed maxPrice");
  }

  const unknownPrice = input.unknownPrice == null || input.unknownPrice === ""
    ? "include"
    : String(input.unknownPrice);
  if (!(["include", "exclude", "only"] as const).includes(unknownPrice as UnknownPricePolicy)) {
    throw new Error("unknownPrice must be include, exclude, or only");
  }
  return { minPrice, maxPrice, unknownPrice: unknownPrice as UnknownPricePolicy };
}

export function publicRating(input: {
  value: number | null;
  sourceUrl: string | null;
  scale: number | null;
  count: number | null;
}): number | null {
  if (
    input.value == null ||
    !Number.isFinite(input.value) ||
    !input.sourceUrl?.trim() ||
    input.scale == null ||
    !Number.isFinite(input.scale) ||
    input.scale <= 0 ||
    input.value < 0 ||
    input.value > input.scale ||
    input.count == null ||
    !Number.isInteger(input.count) ||
    input.count <= 0
  ) {
    return null;
  }
  try {
    validatePublicRemoteUrl(input.sourceUrl);
  } catch {
    return null;
  }
  return input.value;
}

const PHOTO_LICENSES = new Set([
  "cc0",
  "cc0-1.0",
  "cc-by-2.0",
  "cc-by-3.0",
  "cc-by-4.0",
  "cc-by-sa-2.0",
  "cc-by-sa-3.0",
  "cc-by-sa-4.0",
  "public-domain",
  "pexels-license",
  "proprietary-approved",
]);

function normalizeLicense(value: string): string {
  return value.trim().toLowerCase().replace(/[ _]+/g, "-");
}

export function isAllowedPhotoLicense(value: string | null | undefined): boolean {
  return Boolean(value && PHOTO_LICENSES.has(normalizeLicense(value)));
}

function ipv4Number(address: string): number | null {
  const parts = address.split(".").map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    return null;
  }
  return (((parts[0]! << 24) >>> 0) + (parts[1]! << 16) + (parts[2]! << 8) + parts[3]!) >>> 0;
}

function inV4Range(value: number, base: string, bits: number): boolean {
  const baseValue = ipv4Number(base)!;
  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
  return (value & mask) === (baseValue & mask);
}

export function isPublicIpAddress(address: string): boolean {
  const version = isIP(address);
  if (version === 4) {
    const value = ipv4Number(address)!;
    const blocked: Array<[string, number]> = [
      ["0.0.0.0", 8],
      ["10.0.0.0", 8],
      ["100.64.0.0", 10],
      ["127.0.0.0", 8],
      ["169.254.0.0", 16],
      ["172.16.0.0", 12],
      ["192.0.0.0", 24],
      ["192.0.2.0", 24],
      ["192.88.99.0", 24],
      ["192.168.0.0", 16],
      ["198.18.0.0", 15],
      ["198.51.100.0", 24],
      ["203.0.113.0", 24],
      ["224.0.0.0", 4],
      ["240.0.0.0", 4],
    ];
    return !blocked.some(([base, bits]) => inV4Range(value, base, bits));
  }
  if (version === 6) {
    const value = address.toLowerCase();
    if (value === "::" || value === "::1") return false;
    if (
      value.startsWith("64:ff9b:") || value.startsWith("100:") ||
      value.startsWith("2001:db8:") || value.startsWith("2001:10:") || value.startsWith("2002:") ||
      value.startsWith("fc") || value.startsWith("fd") ||
      value.startsWith("fe8") || value.startsWith("fe9") || value.startsWith("fea") || value.startsWith("feb") ||
      value.startsWith("ff")
    ) return false;
    const mapped = value.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped?.[1]) return isPublicIpAddress(mapped[1]);
    const mappedHex = value.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (mappedHex?.[1] && mappedHex[2]) {
      const high = Number.parseInt(mappedHex[1], 16);
      const low = Number.parseInt(mappedHex[2], 16);
      return isPublicIpAddress(`${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`);
    }
    return /^[23][0-9a-f]{3}:/.test(value);
  }
  return false;
}

export function validatePublicRemoteUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new Error("Invalid remote URL");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("Only HTTP(S) URLs are allowed");
  if (url.username || url.password) throw new Error("Remote URL credentials are forbidden");
  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (!hostname || hostname === "localhost" || hostname.endsWith(".localhost") || hostname.endsWith(".local")) {
    throw new Error("Local hostnames are forbidden");
  }
  if (isIP(hostname) && !isPublicIpAddress(hostname)) throw new Error("Private network URL is forbidden");
  return url;
}

export function isPhotoPublishable(input: {
  approved: boolean;
  attribution: string | null;
  licenseCode: string | null;
  sourceUrl: string | null;
  verifiedAt: Date | string | null;
}): boolean {
  const verifiedAt = input.verifiedAt ? new Date(input.verifiedAt).getTime() : Number.NaN;
  if (
    !input.approved ||
    !input.attribution?.trim() ||
    !isAllowedPhotoLicense(input.licenseCode) ||
    !Number.isFinite(verifiedAt)
  ) {
    return false;
  }
  try {
    validatePublicRemoteUrl(input.sourceUrl ?? "");
    return true;
  } catch {
    return false;
  }
}

export function isBelarusCoordinate(lat: number, lng: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lng) && lat >= 51.2 && lat <= 56.3 && lng >= 23.1 && lng <= 32.8;
}
