"use client";

import { useEffect, useState, useMemo } from "react";
import { MapPin, Clock, Star, Search, Filter } from "lucide-react";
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

const CATEGORY_LABELS: Record<string, string> = {
  castle: "Замки",
  palace: "Дворцы",
  church: "Церкви",
  nature: "Природа",
  museum: "Музеи",
  fortress: "Крепости",
  industrial: "Промышленные",
  estate: "Усадьбы",
};

const ALL_LABEL = "Все";

export function CatalogScreenClient() {
  const [attractions, setAttractions] = useState<AttractionDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<string>("all");

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/attractions?limit=200&depth=0", { signal: controller.signal })
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((data) => {
        setAttractions(data.docs ?? []);
        setLoading(false);
      })
      .catch((err) => {
        if (err.name !== "AbortError") {
          console.error("[catalog] fetch error:", err);
          setError("Не удалось загрузить достопримечательности");
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, []);

  const categories = useMemo(() => {
    const seen = new Set<string>();
    attractions.forEach((a) => seen.add(a.category));
    return Array.from(seen);
  }, [attractions]);

  const filtered = useMemo(() => {
    return attractions.filter((a) => {
      const matchesCategory = category === "all" || a.category === category;
      const q = search.toLowerCase();
      const matchesSearch =
        !q ||
        a.name.toLowerCase().includes(q) ||
        a.city.toLowerCase().includes(q) ||
        a.region.toLowerCase().includes(q);
      return matchesCategory && matchesSearch;
    });
  }, [attractions, category, search]);

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 className={styles.title}>Достопримечательности Беларуси</h1>
        <p className={styles.subtitle}>
          Замки, дворцы, природные парки и другие интересные места
        </p>
      </div>

      <div className={styles.controls}>
        <div className={styles.searchBox}>
          <Search size={16} className={styles.searchIcon} />
          <input
            type="search"
            placeholder="Поиск по названию, городу, области..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className={styles.searchInput}
          />
        </div>
        <div className={styles.filters}>
          <Filter size={14} className={styles.filterIcon} />
          <button
            className={`${styles.filterBtn} ${category === "all" ? styles.active : ""}`}
            onClick={() => setCategory("all")}
          >
            {ALL_LABEL}
          </button>
          {categories.map((cat) => (
            <button
              key={cat}
              className={`${styles.filterBtn} ${category === cat ? styles.active : ""}`}
              onClick={() => setCategory(cat)}
            >
              {CATEGORY_LABELS[cat] ?? cat}
            </button>
          ))}
        </div>
      </div>

      {loading && (
        <div className={styles.state}>
          <div className={styles.spinner} />
          <p>Загружаем достопримечательности…</p>
        </div>
      )}

      {error && (
        <div className={styles.state}>
          <p className={styles.error}>{error}</p>
        </div>
      )}

      {!loading && !error && filtered.length === 0 && (
        <div className={styles.state}>
          <p>Ничего не найдено. Попробуйте изменить фильтры.</p>
        </div>
      )}

      {!loading && !error && (
        <div className={styles.grid}>
          {filtered.map((a) => (
            <article key={a.id} className={styles.card}>
              {a.image && (
                <div className={styles.cardImage}>
                  <img src={a.image} alt={a.name} loading="lazy" />
                  <span className={styles.cardBadge}>{CATEGORY_LABELS[a.category] ?? a.category}</span>
                </div>
              )}
              <div className={styles.cardBody}>
                <h2 className={styles.cardTitle}>{a.name}</h2>
                <div className={styles.cardMeta}>
                  <span className={styles.metaItem}>
                    <MapPin size={12} />
                    {a.city}, {a.region}
                  </span>
                  <span className={styles.metaItem}>
                    <Clock size={12} />
                    {a.estimatedTime}
                  </span>
                  <span className={styles.metaItem}>
                    <Star size={12} />
                    {a.rating.toFixed(1)}
                  </span>
                </div>
                <p className={styles.cardDesc}>{a.description}</p>
                <div className={styles.cardFooter}>
                  <span className={styles.cardPrice}>
                    {a.entryFee > 0 ? `${a.entryFee} BYN` : "Бесплатно"}
                  </span>
                  {a.bestSeason && (
                    <span className={styles.cardSeason}>{a.bestSeason}</span>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
