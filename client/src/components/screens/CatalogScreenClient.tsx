"use client";

import { memo, useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Clock, MapPin, Search } from "lucide-react";
import { getPublicApiBase } from "@/lib/backendUrl";
import { defaultVisitDuration } from "@/lib/catalogLocations";
import { catalogLanguage, catalogLocalizedName, catalogLocalizedDescription, catalogLocalizedMeta, catalogLocalizedCityLabel, citiesMatchingTranslation } from "@/lib/catalogLocalization";
import styles from "./CatalogScreenClient.module.scss";
import { CatalogRatingStars } from "@/components/CatalogRatingStars";

type Locale = "ru" | "en" | "be" | "zh";

interface CatalogApiItem {
  id: string;
  name: string;
  names?: Partial<Record<Locale, string>>;
  description: string;
  descriptions?: Partial<Record<Locale, string>>;
  coordinates: [number, number];
  category: string;
  city?: string;
  region?: string;
  address?: string;
  priceDetails?: string;
  workingHours?: string | null;
  contacts?: { website?: string | null; email?: string | null; phone?: string | null };
  source?: { url?: string | null; stale: boolean };
  rating: number | null;
  ratingMeta?: { scale: number; count: number } | null;
  duration?: string | null;
  entryFee?: number | null;
  entryFeeMeta?: { stale: boolean } | null;
  image?: string;
  photo?: { attribution: string; license: string; sourceUrl?: string | null } | null;
  bestSeason?: string;
  themeTags?: string[];
  aliases?: string[];
  unescoStatus?: "world-heritage" | "tentative" | "intangible" | null;
  protectedAreaTags?: string[];
  alesyaEnabled?: boolean;
}

interface CatalogApiPage {
  items: CatalogApiItem[];
  cities?: string[];
  totalPages: number;
}

const PAGE_SIZE = 48;
const categories = ["culture", "food", "nature", "entertainment"];

type ThemeCollection = { value: string; query: string; labelKey: string };
const themeCollections: ThemeCollection[] = [
  { value: "sightseeing", query: "sightseeing", labelKey: "catalog.collections.sightseeing" },
  { value: "lodging", query: "lodging", labelKey: "catalog.collections.lodging" },
  { value: "unesco", query: "unesco-world-heritage,unesco-tentative,unesco-intangible", labelKey: "catalog.collections.unesco" },
  { value: "unesco-world-heritage", query: "unesco-world-heritage", labelKey: "catalog.collections.unescoWorldHeritage" },
  { value: "unesco-tentative", query: "unesco-tentative", labelKey: "catalog.collections.unescoTentative" },
  { value: "unesco-intangible", query: "unesco-intangible", labelKey: "catalog.collections.unescoIntangible" },
  { value: "eco-tourism", query: "eco-tourism", labelKey: "catalog.collections.ecoTourism" },
  { value: "religious-tourism", query: "religious-tourism", labelKey: "catalog.collections.religiousTourism" },
  { value: "ethno-tourism", query: "ethno-tourism", labelKey: "catalog.collections.ethnoTourism" },
  { value: "military-history", query: "military-history", labelKey: "catalog.collections.militaryHistory" },
  { value: "gastronomic-tourism", query: "gastronomic-tourism", labelKey: "catalog.collections.gastronomicTourism" },
  { value: "active-tourism", query: "active-tourism", labelKey: "catalog.collections.activeTourism" },
  { value: "agritourism", query: "agritourism", labelKey: "catalog.collections.agritourism" },
  { value: "event-tourism", query: "event-tourism", labelKey: "catalog.collections.eventTourism" },
  { value: "educational-tourism", query: "educational-tourism", labelKey: "catalog.collections.educationalTourism" },
  { value: "business-tourism", query: "business-tourism", labelKey: "catalog.collections.businessTourism" },
  { value: "industrial-tourism", query: "industrial-tourism", labelKey: "catalog.collections.industrialTourism" },
  { value: "hunting-tourism", query: "hunting-tourism", labelKey: "catalog.collections.huntingTourism" },
  { value: "national-park", query: "national-park", labelKey: "catalog.collections.nationalPark" },
  { value: "nature-reserve", query: "nature-reserve", labelKey: "catalog.collections.natureReserve" },
  { value: "zakaznik", query: "zakaznik", labelKey: "catalog.collections.zakaznik" },
  { value: "ramsar", query: "ramsar", labelKey: "catalog.collections.ramsar" },
  { value: "biosphere", query: "biosphere", labelKey: "catalog.collections.biosphere" },
];


function normalizeCatalogText(value: string | undefined): string {
  return String(value ?? "").toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function catalogIdentity(item: CatalogApiItem): string {
  const name = normalizeCatalogText(item.names?.ru || item.name);
  const [lat, lng] = item.coordinates ?? [];
  if (Number.isFinite(lat) && Number.isFinite(lng)) return `${name}|${lat.toFixed(4)}|${lng.toFixed(4)}`;
  return `${name}|${normalizeCatalogText(item.address || item.city || item.region)}`;
}

function dedupeCatalogItems(items: CatalogApiItem[]): CatalogApiItem[] {
  const byKey = new Map<string, CatalogApiItem>();
  for (const item of items) {
    const key = catalogIdentity(item);
    const current = byKey.get(key);
    if (!current || (!current.image && item.image) || (!current.description && item.description)) byKey.set(key, item);
  }
  return [...byKey.values()];
}

const localeCode = catalogLanguage;

const CatalogPhoto = memo(function CatalogPhoto({ item, title, onFailure }: { item: CatalogApiItem; title: string; onFailure: () => void }) {
  const [failed, setFailed] = useState(false);
  if (!item.image || !item.photo || failed) return null;
  const src = item.image.startsWith("/api/")
    ? `${getPublicApiBase()}${item.image.slice(4)}`
    : item.image;
  return (
    <div className={styles.cardImage}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img data-testid={`catalog-photo-${item.id}`} src={src} alt={title} loading="lazy" decoding="async" onError={() => { setFailed(true); onFailure(); }} />
    </div>
  );
});

const CatalogCard = memo(function CatalogCard({ item }: { item: CatalogApiItem }) {
  const { t, i18n } = useTranslation();
  const [photoFailed, setPhotoFailed] = useState(false);
  const locale = localeCode(i18n.language);
  const title = catalogLocalizedName(item, locale);
  const description = catalogLocalizedDescription(item, locale);
  const cityRegion = [catalogLocalizedMeta(item, "city", locale), catalogLocalizedMeta(item, "region", locale)].filter(Boolean).join(", ");
  // Preserve the original street address: it cannot be safely translated from a city dictionary.
  const location = locale === "ru" ? (item.address || cityRegion)
    : [cityRegion, item.address && !cityRegion.includes(item.address) ? item.address : ""].filter(Boolean).join(" · ");
  const price = item.entryFee == null
    ? null
    : `${item.entryFee} BYN${item.entryFeeMeta?.stale ? ` · ${t("catalog.stale")}` : ""}`;
  const visitDuration = item.duration?.trim() || defaultVisitDuration(i18n.language);

  if (!item.image || !item.photo || photoFailed) return null;

  return (
    <article className={styles.card} data-testid={`catalog-card-${item.id}`}>
      <CatalogPhoto item={item} title={title} onFailure={() => setPhotoFailed(true)} />
      <div className={styles.cardBody}>
        <h2 className={styles.cardTitle}>{title}</h2>
        <CatalogRatingStars rating={item.rating} />
        <div className={styles.cardMeta}>
          {location && <span className={styles.metaItem}><MapPin size={12} aria-hidden />{location}</span>}
          {item.workingHours && <span className={styles.metaItem}><Clock size={12} aria-hidden />{catalogLocalizedMeta(item, "workingHours", locale)}</span>}
          {!item.workingHours && <span className={styles.metaItem}><Clock size={12} aria-hidden />{visitDuration}</span>}

        </div>
        <p className={styles.cardDesc}>{description}</p>
        <div className={styles.cardFooter}>
          {price && <span className={styles.cardPrice} title={item.priceDetails || undefined}>{price}</span>}
          {item.bestSeason && <span className={styles.cardSeason}>{catalogLocalizedMeta(item, "bestSeason", locale)}</span>}
        </div>
      </div>
    </article>
  );
});

export function CatalogScreenClient() {
  const { t, i18n } = useTranslation();
  const [items, setItems] = useState<CatalogApiItem[]>([]);
  const [cities, setCities] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [theme, setTheme] = useState("");
  const [city, setCity] = useState("");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [unknownPrice, setUnknownPrice] = useState("include");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loadingMore, setLoadingMore] = useState(false);
  const requestVersionRef = useRef(0);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const buildParams = useCallback((requestedPage: number) => {
    const params = new URLSearchParams({ limit: String(PAGE_SIZE), page: String(requestedPage), unknownPrice, withPhoto: "1" });
    if (category !== "all") params.set("category", category);
    const themeQuery = themeCollections.find((item) => item.value === theme)?.query;
    if (themeQuery) params.set("theme", themeQuery);
    if (city) params.set("city", city);
    if (debouncedSearch) {
      params.set("q", debouncedSearch);
      const cities = citiesMatchingTranslation(debouncedSearch, i18n.language);
      if (cities.length) params.set("matchedCities", cities.join(","));
    }
    if (minPrice) params.set("minPrice", minPrice);
    if (maxPrice) params.set("maxPrice", maxPrice);
    return params;
  }, [category, city, debouncedSearch, i18n.language, maxPrice, minPrice, theme, unknownPrice]);

  useEffect(() => {
    const controller = new AbortController();
    const version = ++requestVersionRef.current;
    const baseUrl = `${getPublicApiBase()}/locations/catalog`;
    setLoading(true);
    setLoadingMore(false);
    setError(null);
    setPage(1);
    fetch(`${baseUrl}?${buildParams(1).toString()}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return (await response.json()) as CatalogApiPage;
      })
      .then((result) => {
        if (requestVersionRef.current !== version) return;
        setItems(dedupeCatalogItems(result.items ?? []));
        setCities(result.cities ?? []);
        setTotalPages(Math.max(1, result.totalPages || 1));
        setLoading(false);
      })
      .catch((caught: Error) => {
        if (caught.name === "AbortError" || requestVersionRef.current !== version) return;
        setError(t("catalog.loadError"));
        setLoading(false);
      });
    return () => controller.abort();
  }, [buildParams, t]);

  const loadMore = useCallback(async () => {
    if (loading || loadingMore || page >= totalPages) return;
    const version = requestVersionRef.current;
    const nextPage = page + 1;
    setLoadingMore(true);
    try {
      const response = await fetch(`${getPublicApiBase()}/locations/catalog?${buildParams(nextPage).toString()}`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const result = (await response.json()) as CatalogApiPage;
      if (requestVersionRef.current !== version) return;
      setItems((current) => dedupeCatalogItems([...current, ...(result.items ?? [])]));
      setPage(nextPage);
      setTotalPages(Math.max(nextPage, result.totalPages || nextPage));
    } catch {
      if (requestVersionRef.current === version) setTotalPages(page);
    } finally {
      if (requestVersionRef.current === version) setLoadingMore(false);
    }
  }, [buildParams, loading, loadingMore, page, totalPages]);

  useEffect(() => {
    const node = loadMoreRef.current;
    if (!node || loading || loadingMore || page >= totalPages) return;
    const observer = new IntersectionObserver(
      (entries) => { if (entries.some((entry) => entry.isIntersecting)) void loadMore(); },
      { rootMargin: "480px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [loadMore, loading, loadingMore, page, totalPages]);

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 className={styles.title}>{t("catalog.title")}</h1>
        <p className={styles.subtitle}>{t("catalog.subtitle")}</p>
      </div>

      <div className={styles.controls}>
        <div className={styles.searchBox}>
          <Search size={16} className={styles.searchIcon} aria-hidden />
          <input type="search" placeholder={t("catalog.searchPlaceholder")} value={search} onChange={(event) => setSearch(event.target.value)} className={styles.searchInput} />
        </div>
        <div className={styles.filters} aria-label={t("catalog.categoryFilter")}>
          {["all", ...categories].map((value) => (
            <button key={value} type="button" className={`${styles.filterBtn} ${category === value ? styles.active : ""}`} onClick={() => setCategory(value)} aria-pressed={category === value}>
              {value === "all" ? t("catalog.all") : t(`catalog.categories.${value}`)}
            </button>
          ))}
        </div>
        <div className={styles.advancedFilters}>
          <label><span>{t("catalog.collectionFilter")}</span><select value={theme} onChange={(event) => setTheme(event.target.value)}><option value="">{t("catalog.allCollections")}</option>{themeCollections.map((item) => <option key={item.value} value={item.value}>{t(item.labelKey)}</option>)}</select></label>
          <label><span>{t("catalog.city")}</span><select value={city} onChange={(event) => setCity(event.target.value)}><option value="">{t("catalog.allCities")}</option>{cities.map((value) => <option key={value} value={value}>{catalogLocalizedCityLabel(value, i18n.language)}</option>)}</select></label>
          <label><span>{t("catalog.minPrice")}</span><input type="number" min="0" max="1000000" step="1" value={minPrice} onChange={(event) => setMinPrice(event.target.value)} /></label>
          <label><span>{t("catalog.maxPrice")}</span><input type="number" min="0" max="1000000" step="1" value={maxPrice} onChange={(event) => setMaxPrice(event.target.value)} /></label>
          <label><span>{t("catalog.unknownPrices")}</span><select value={unknownPrice} onChange={(event) => setUnknownPrice(event.target.value)}><option value="include">{t("catalog.unknownInclude")}</option><option value="exclude">{t("catalog.unknownExclude")}</option><option value="only">{t("catalog.unknownOnly")}</option></select></label>
        </div>
        <p className={styles.pricePolicy}>{t("catalog.pricePolicy")}</p>
      </div>

      {loading && <div className={styles.state}><div className={styles.spinner} /><p>{t("catalog.loading")}</p></div>}
      {error && <div className={styles.state}><p className={styles.error}>{error}</p></div>}
      {!loading && !error && items.length === 0 && <div className={styles.state}><p>{t("catalog.noResults")}</p></div>}
      {!loading && !error && items.length > 0 && <div className={styles.grid}>{items.map((item) => <CatalogCard key={item.id} item={item} />)}</div>}
      <div ref={loadMoreRef} className={styles.loadMoreSentinel} aria-hidden />
    </div>
  );
}
