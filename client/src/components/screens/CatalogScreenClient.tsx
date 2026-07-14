"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { MapPin, Clock, Star, Search, Filter } from "lucide-react";
import { getPublicApiBase } from "@/lib/backendUrl";
import styles from "./CatalogScreenClient.module.scss";

interface AttractionDoc {
  id: string;
  name: string;
  nameEn?: string;
  description: string;
  descriptionEn?: string;
  lat: number;
  lon: number;
  category: string;
  city: string;
  region: string;
  rating: number;
  estimatedTime: string;
  entryFee: number;
  image?: string;
  workingHours?: string;
  bestSeason?: string;
}

interface CatalogApiItem {
  id: string;
  name: string;
  nameEn?: string;
  description: string;
  coordinates: [number, number];
  category: string;
  city?: string;
  region?: string;
  rating: number;
  duration?: string;
  entryFee?: number;
  image?: string;
  workingHours?: string;
  bestSeason?: string;
}

interface CatalogApiPage {
  items: CatalogApiItem[];
  totalPages: number;
}

function mapCatalogItem(item: CatalogApiItem): AttractionDoc {
  return {
    id: item.id,
    name: item.name,
    nameEn: item.nameEn,
    description: item.description,
    lat: Number(item.coordinates?.[0]),
    lon: Number(item.coordinates?.[1]),
    category: item.category,
    city: item.city ?? "Беларусь",
    region: item.region ?? "",
    rating: Number(item.rating ?? 0),
    estimatedTime: item.duration ?? "—",
    entryFee: Number(item.entryFee ?? 0),
    image: item.image?.startsWith("/api/")
      ? `${getPublicApiBase()}${item.image.slice(4)}`
      : item.image,
    workingHours: item.workingHours,
    bestSeason: item.bestSeason,
  };
}

const PAGE_SIZE = 24;

const CatalogCard = memo(function CatalogCard({ attraction }: { attraction: AttractionDoc }) {
  const { t, i18n } = useTranslation();
  const isEnglish = i18n.language.startsWith("en");
  const title = isEnglish && attraction.nameEn ? attraction.nameEn : attraction.name;
  const description = isEnglish && attraction.descriptionEn ? attraction.descriptionEn : attraction.description;

  return (
    <article className={styles.card}>
      {attraction.image && (
        <div className={styles.cardImage}>
          <img src={attraction.image} alt={title} loading="lazy" decoding="async" />
          <span className={styles.cardBadge}>{t(`catalog.categories.${attraction.category}`, { defaultValue: attraction.category })}</span>
        </div>
      )}
      <div className={styles.cardBody}>
        <h2 className={styles.cardTitle}>{title}</h2>
        <div className={styles.cardMeta}>
          <span className={styles.metaItem}>
            <MapPin size={12} />
            {attraction.city}, {attraction.region}
          </span>
          <span className={styles.metaItem}>
            <Clock size={12} />
            {attraction.estimatedTime}
          </span>
          <span className={styles.metaItem}>
            <Star size={12} />
            {attraction.rating.toFixed(1)}
          </span>
        </div>
        <p className={styles.cardDesc}>{description}</p>
        <div className={styles.cardFooter}>
          <span className={styles.cardPrice}>
            {attraction.entryFee > 0 ? `${attraction.entryFee} BYN` : t("pricing.free")}
          </span>
          {attraction.bestSeason && <span className={styles.cardSeason}>{attraction.bestSeason}</span>}
        </div>
      </div>
    </article>
  );
});

export function CatalogScreenClient() {
  const { t } = useTranslation();
  const [attractions, setAttractions] = useState<AttractionDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<string>("all");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const baseUrl = `${getPublicApiBase()}/locations/catalog`;
    fetch(`${baseUrl}?limit=48&page=1`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const first = (await response.json()) as CatalogApiPage;
        const remaining = Array.from(
          { length: Math.max(0, first.totalPages - 1) },
          (_, index) => index + 2,
        );
        const pages = await Promise.all(
          remaining.map(async (page) => {
            const next = await fetch(`${baseUrl}?limit=48&page=${page}`, { signal: controller.signal });
            if (!next.ok) throw new Error(`HTTP ${next.status}`);
            return (await next.json()) as CatalogApiPage;
          }),
        );
        return [...(first.items ?? []), ...pages.flatMap((page) => page.items ?? [])];
      })
      .then((items) => {
        setAttractions(items.map(mapCatalogItem));
        setLoading(false);
      })
      .catch((err) => {
        if (err.name !== "AbortError") {
          console.error("[catalog] fetch error:", err);
          setError(t("catalog.loadError"));
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, [t]);

  const categories = useMemo(() => {
    const seen = new Set<string>();
    attractions.forEach((attraction) => seen.add(attraction.category));
    return Array.from(seen);
  }, [attractions]);

  const filtered = useMemo(() => {
    return attractions.filter((attraction) => {
      const matchesCategory = category === "all" || attraction.category === category;
      const q = search.toLowerCase();
      const matchesSearch =
        !q ||
        attraction.name.toLowerCase().includes(q) ||
        (attraction.nameEn ?? "").toLowerCase().includes(q) ||
        attraction.city.toLowerCase().includes(q) ||
        attraction.region.toLowerCase().includes(q);
      return matchesCategory && matchesSearch;
    });
  }, [attractions, category, search]);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [category, search]);

  const visibleItems = useMemo(
    () => filtered.slice(0, visibleCount),
    [filtered, visibleCount],
  );

  const loadMore = useCallback(() => {
    setVisibleCount((count) => Math.min(count + PAGE_SIZE, filtered.length));
  }, [filtered.length]);

  useEffect(() => {
    const node = loadMoreRef.current;
    if (!node || visibleCount >= filtered.length) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) loadMore();
      },
      { rootMargin: "240px" },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [filtered.length, loadMore, visibleCount]);

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 className={styles.title}>{t("catalog.title")}</h1>
        <p className={styles.subtitle}>{t("catalog.subtitle")}</p>
      </div>

      <div className={styles.controls}>
        <div className={styles.searchBox}>
          <Search size={16} className={styles.searchIcon} />
          <input
            type="search"
            placeholder={t("catalog.searchPlaceholder")}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className={styles.searchInput}
          />
        </div>
        <div className={styles.filters}>
          <Filter size={14} className={styles.filterIcon} />
          <button
            className={`${styles.filterBtn} ${category === "all" ? styles.active : ""}`}
            onClick={() => setCategory("all")}
          >
            {t("catalog.all")}
          </button>
          {categories.map((cat) => (
            <button
              key={cat}
              className={`${styles.filterBtn} ${category === cat ? styles.active : ""}`}
              onClick={() => setCategory(cat)}
            >
              {t(`catalog.categories.${cat}`, { defaultValue: cat })}
            </button>
          ))}
        </div>
      </div>

      {loading && (
        <div className={styles.state}>
          <div className={styles.spinner} />
          <p>{t("catalog.loading")}</p>
        </div>
      )}

      {error && (
        <div className={styles.state}>
          <p className={styles.error}>{error}</p>
        </div>
      )}

      {!loading && !error && filtered.length === 0 && (
        <div className={styles.state}>
          <p>{t("catalog.noResults")}</p>
        </div>
      )}

      {!loading && !error && visibleItems.length > 0 && (
        <>
          <div className={styles.grid}>
            {visibleItems.map((attraction) => (
              <CatalogCard key={attraction.id} attraction={attraction} />
            ))}
          </div>
          {visibleCount < filtered.length && (
            <div ref={loadMoreRef} className={styles.loadMoreSentinel} aria-hidden />
          )}
        </>
      )}
    </div>
  );
}
