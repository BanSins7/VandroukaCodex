"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Clock, Filter, MapPin, Search, Star } from "lucide-react";
import { getPublicApiBase } from "@/lib/backendUrl";
import styles from "./CatalogScreenClient.module.scss";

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
  rating: number | null;
  ratingMeta?: { sourceUrl: string; scale: number; count: number } | null;
  duration?: string | null;
  entryFee?: number | null;
  entryFeeMeta?: { stale: boolean } | null;
  image?: string;
  photo?: { attribution: string; license: string; sourceUrl: string } | null;
  bestSeason?: string;
}

interface CatalogApiPage {
  items: CatalogApiItem[];
  cities?: string[];
  totalPages: number;
}

const PAGE_SIZE = 24;
const categories = ["culture", "food", "nature", "entertainment"];

function localeCode(language: string): Locale {
  if (language.startsWith("en")) return "en";
  if (language.startsWith("be")) return "be";
  if (language.startsWith("zh")) return "zh";
  return "ru";
}

const CatalogPhoto = memo(function CatalogPhoto({ item, title }: { item: CatalogApiItem; title: string }) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  if (!item.image || !item.photo || failed) return null;
  const src = item.image.startsWith("/api/")
    ? `${getPublicApiBase()}${item.image.slice(4)}`
    : item.image;
  return (
    <div className={styles.cardImage}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img data-testid={`catalog-photo-${item.id}`} src={src} alt={title} loading="lazy" decoding="async" onError={() => setFailed(true)} />
      <span className={styles.cardBadge}>{t(`catalog.categories.${item.category}`)}</span>
      <a
        className={styles.photoCredit}
        href={item.photo.sourceUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={t("catalog.photoCreditAria", { attribution: item.photo.attribution, license: item.photo.license })}
      >
        {item.photo.attribution} · {item.photo.license}
      </a>
    </div>
  );
});

const CatalogCard = memo(function CatalogCard({ item }: { item: CatalogApiItem }) {
  const { t, i18n } = useTranslation();
  const locale = localeCode(i18n.language);
  const title = item.names?.[locale] || item.name;
  const description = item.descriptions?.[locale] || item.description;
  const location = [item.city, item.region].filter(Boolean).join(", ");
  const price = item.entryFee == null
    ? t("catalog.unknownPrice")
    : `${item.entryFee} BYN${item.entryFeeMeta?.stale ? ` · ${t("catalog.stale")}` : ""}`;

  return (
    <article className={styles.card} data-testid={`catalog-card-${item.id}`}>
      <CatalogPhoto item={item} title={title} />
      <div className={styles.cardBody}>
        <span className={styles.inlineBadge}>{t(`catalog.categories.${item.category}`)}</span>
        <h2 className={styles.cardTitle}>{title}</h2>
        <div className={styles.cardMeta}>
          {location && <span className={styles.metaItem}><MapPin size={12} aria-hidden />{location}</span>}
          {item.duration && <span className={styles.metaItem}><Clock size={12} aria-hidden />{item.duration}</span>}
          {item.rating != null && item.ratingMeta && (
            <a className={styles.metaItem} href={item.ratingMeta.sourceUrl} target="_blank" rel="noopener noreferrer">
              <Star size={12} aria-hidden />{item.rating.toFixed(1)}/{item.ratingMeta.scale} · {item.ratingMeta.count}
            </a>
          )}
        </div>
        <p className={styles.cardDesc}>{description}</p>
        <div className={styles.cardFooter}>
          <span className={styles.cardPrice}>{price}</span>
          {item.bestSeason && <span className={styles.cardSeason}>{item.bestSeason}</span>}
        </div>
      </div>
    </article>
  );
});

export function CatalogScreenClient() {
  const { t } = useTranslation();
  const [items, setItems] = useState<CatalogApiItem[]>([]);
  const [cities, setCities] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [city, setCity] = useState("");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [unknownPrice, setUnknownPrice] = useState("include");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ limit: "48", page: "1", unknownPrice });
    if (category !== "all") params.set("category", category);
    if (city) params.set("city", city);
    if (debouncedSearch) params.set("q", debouncedSearch);
    if (minPrice) params.set("minPrice", minPrice);
    if (maxPrice) params.set("maxPrice", maxPrice);
    const baseUrl = `${getPublicApiBase()}/locations/catalog`;
    setLoading(true);
    setError(null);
    fetch(`${baseUrl}?${params.toString()}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const first = (await response.json()) as CatalogApiPage;
        const remaining = Array.from({ length: Math.max(0, first.totalPages - 1) }, (_, index) => index + 2);
        const pages = await Promise.all(remaining.map(async (page) => {
          const nextParams = new URLSearchParams(params);
          nextParams.set("page", String(page));
          const next = await fetch(`${baseUrl}?${nextParams.toString()}`, { signal: controller.signal });
          if (!next.ok) throw new Error(`HTTP ${next.status}`);
          return (await next.json()) as CatalogApiPage;
        }));
        return { items: [...(first.items ?? []), ...pages.flatMap((page) => page.items ?? [])], cities: first.cities ?? [] };
      })
      .then((result) => {
        setItems(result.items);
        setCities(result.cities);
        setVisibleCount(PAGE_SIZE);
        setLoading(false);
      })
      .catch((caught: Error) => {
        if (caught.name === "AbortError") return;
        setError(t("catalog.loadError"));
        setLoading(false);
      });
    return () => controller.abort();
  }, [category, city, debouncedSearch, maxPrice, minPrice, t, unknownPrice]);

  const visibleItems = useMemo(() => items.slice(0, visibleCount), [items, visibleCount]);
  const loadMore = useCallback(() => setVisibleCount((count) => Math.min(count + PAGE_SIZE, items.length)), [items.length]);

  useEffect(() => {
    const node = loadMoreRef.current;
    if (!node || visibleCount >= items.length) return;
    const observer = new IntersectionObserver(
      (entries) => { if (entries.some((entry) => entry.isIntersecting)) loadMore(); },
      { rootMargin: "240px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [items.length, loadMore, visibleCount]);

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
          <Filter size={14} className={styles.filterIcon} aria-hidden />
          {["all", ...categories].map((value) => (
            <button key={value} type="button" className={`${styles.filterBtn} ${category === value ? styles.active : ""}`} onClick={() => setCategory(value)} aria-pressed={category === value}>
              {value === "all" ? t("catalog.all") : t(`catalog.categories.${value}`)}
            </button>
          ))}
        </div>
        <div className={styles.advancedFilters}>
          <label><span>{t("catalog.city")}</span><select value={city} onChange={(event) => setCity(event.target.value)}><option value="">{t("catalog.allCities")}</option>{cities.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
          <label><span>{t("catalog.minPrice")}</span><input type="number" min="0" max="1000000" step="1" value={minPrice} onChange={(event) => setMinPrice(event.target.value)} /></label>
          <label><span>{t("catalog.maxPrice")}</span><input type="number" min="0" max="1000000" step="1" value={maxPrice} onChange={(event) => setMaxPrice(event.target.value)} /></label>
          <label><span>{t("catalog.unknownPrices")}</span><select value={unknownPrice} onChange={(event) => setUnknownPrice(event.target.value)}><option value="include">{t("catalog.unknownInclude")}</option><option value="exclude">{t("catalog.unknownExclude")}</option><option value="only">{t("catalog.unknownOnly")}</option></select></label>
        </div>
        <p className={styles.pricePolicy}>{t("catalog.pricePolicy")}</p>
      </div>

      {loading && <div className={styles.state}><div className={styles.spinner} /><p>{t("catalog.loading")}</p></div>}
      {error && <div className={styles.state}><p className={styles.error}>{error}</p></div>}
      {!loading && !error && items.length === 0 && <div className={styles.state}><p>{t("catalog.noResults")}</p></div>}
      {!loading && !error && visibleItems.length > 0 && <div className={styles.grid}>{visibleItems.map((item) => <CatalogCard key={item.id} item={item} />)}</div>}
      <div ref={loadMoreRef} className={styles.loadMoreSentinel} aria-hidden />
    </div>
  );
}
