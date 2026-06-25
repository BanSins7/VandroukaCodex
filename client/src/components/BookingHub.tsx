"use client";

import { useState } from "react";
import {
  MapPin, Calendar as CalendarIcon, Users, Search,
  Train, Plane, Bus, Hotel, HelpCircle,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { useTripsStore } from "../store/tripsStore";
import { showToast } from "../lib/toast";
import { cn } from "../lib/utils";
import styles from "./BookingHub.module.scss";

// ── Types ──────────────────────────────────────────────────────────────────

type TransportType = "train" | "flight" | "bus" | "hotel";

interface SearchResult {
  id: string;
  type: TransportType;
  label: string;
  route: string;
  price: string;
  time: string;
  canBookDirect: boolean;
  actionLabel: string;
}

// ── Mock data (заглушка, позже — реальный API) ────────────────────────────

const MOCK_RESULTS: SearchResult[] = [
  { id: "tr1", type: "train", label: "Поезд", route: "Минск → Брест", price: "25–45 BYN", time: "3ч 40м", canBookDirect: true, actionLabel: "Поиск билетов" },
  { id: "tr2", type: "train", label: "Поезд", route: "Минск → Гродно", price: "20–38 BYN", time: "4ч 20м", canBookDirect: true, actionLabel: "Поиск билетов" },
  { id: "tr3", type: "train", label: "Поезд", route: "Минск → Витебск", price: "18–32 BYN", time: "4ч 00м", canBookDirect: true, actionLabel: "Поиск билетов" },
  { id: "fl1", type: "flight", label: "Авиа", route: "Минск → Москва", price: "120–250 BYN", time: "1ч 30м", canBookDirect: true, actionLabel: "Поиск билетов" },
  { id: "fl2", type: "flight", label: "Авиа", route: "Минск → Калининград", price: "80–180 BYN", time: "1ч 10м", canBookDirect: true, actionLabel: "Поиск билетов" },
  { id: "bu1", type: "bus", label: "Автобус", route: "Минск → Несвиж", price: "10–15 BYN", time: "1ч 30м", canBookDirect: false, actionLabel: "Доступно с нашей помощью" },
  { id: "bu2", type: "bus", label: "Маршрутка", route: "Минск → Мир", price: "8–12 BYN", time: "1ч 15м", canBookDirect: false, actionLabel: "Доступно с нашей помощью" },
  { id: "bu3", type: "bus", label: "Автобус", route: "Минск → Заславль", price: "3–5 BYN", time: "40м", canBookDirect: false, actionLabel: "Доступно с нашей помощью" },
  { id: "ht1", type: "hotel", label: "Отель", route: "Минск, центр", price: "80–200 BYN/ночь", time: "", canBookDirect: true, actionLabel: "Поиск отелей" },
  { id: "ht2", type: "hotel", label: "Отель", route: "Брест, центр", price: "60–150 BYN/ночь", time: "", canBookDirect: true, actionLabel: "Поиск отелей" },
  { id: "ht3", type: "hotel", label: "Отель", route: "Гродно, центр", price: "55–130 BYN/ночь", time: "", canBookDirect: true, actionLabel: "Поиск отелей" },
];

// ── Icons ──────────────────────────────────────────────────────────────────

const TYPE_ICONS: Record<TransportType, React.ReactNode> = {
  train: <Train size={16} />,
  flight: <Plane size={16} />,
  bus: <Bus size={16} />,
  hotel: <Hotel size={16} />,
};

// ── Main component ─────────────────────────────────────────────────────────

export function BookingHub() {
  const { t } = useTranslation();
  const { trips, activeTrip: activeTripId } = useTripsStore();
  const activeTrip = trips.find(t => t.id === activeTripId) ?? null;
  const destination = activeTrip?.route?.destination;

  const [from, setFrom] = useState("Минск");
  const [to, setTo] = useState(destination?.split("→").pop()?.trim() || "");
  const [departDate, setDepartDate] = useState("");
  const [returnDate, setReturnDate] = useState("");
  const [passengers, setPassengers] = useState(1);
  const [results, setResults] = useState<SearchResult[] | null>(null);
  const [searched, setSearched] = useState(false);

  const handleSearch = () => {
    if (!to.trim()) {
      showToast.error(t("booking.fillDestination", "Укажите пункт назначения"));
      return;
    }
    setResults(MOCK_RESULTS);
    setSearched(true);
  };

  const handleAction = (result: SearchResult) => {
    if (result.canBookDirect) {
      // Открыть внешний сайт для бронирования
      const urls: Record<string, string> = {
        train: `https://pass.rw.by/ru/search/?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
        flight: `https://www.aviasales.by/search/${encodeURIComponent(to)}`,
        hotel: `https://hotellook.by/search?q=${encodeURIComponent(to)}`,
      };
      const url = urls[result.type];
      if (url) window.open(url, "_blank", "noopener,noreferrer");
    } else {
      // Заглушка для того, что нельзя забронировать самому
      showToast.info("Этот вариант доступен с нашей помощью — скоро мы свяжемся с вами.");
    }
  };

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div className={styles.headerText}>
          <h1 className={styles.title}>{t("booking.title", "Бронирование")}</h1>
          <p className={styles.subtitle}>{t("booking.subtitle", "Билеты, отели и трансфер в одном месте")}</p>
        </div>
      </div>

      {/* ── Unified Search Form ── */}
      <div className={styles.searchForm}>
        <div className={styles.formGrid}>
          <div className={styles.field}>
            <label className={styles.fieldLabel}><MapPin size={14} />{t("booking.from", "Откуда")}</label>
            <input className={styles.input} value={from} onChange={e => setFrom(e.target.value)} placeholder="Минск" />
          </div>
          <div className={styles.field}>
            <label className={styles.fieldLabel}><MapPin size={14} />{t("booking.to", "Куда")}</label>
            <input className={styles.input} value={to} onChange={e => setTo(e.target.value)} placeholder="Брест, Гродно…" />
          </div>
          <div className={styles.field}>
            <label className={styles.fieldLabel}><CalendarIcon size={14} />{t("booking.date", "Дата")}</label>
            <input className={styles.input} type="date" value={departDate} onChange={e => setDepartDate(e.target.value)} />
          </div>
          <div className={styles.field}>
            <label className={styles.fieldLabel}><CalendarIcon size={14} />{t("booking.returnDate", "Обратно")}</label>
            <input className={styles.input} type="date" value={returnDate} onChange={e => setReturnDate(e.target.value)} />
          </div>
          <div className={cn(styles.field, styles.fieldWide)}>
            <label className={styles.fieldLabel}><Users size={14} />{t("booking.passengers", "Пассажиров")}</label>
            <input className={styles.input} type="number" min="1" max="9" value={passengers} onChange={e => setPassengers(Number(e.target.value))} />
          </div>
        </div>
        <button className={styles.searchBtn} onClick={handleSearch}>
          <Search size={18} /> Показать
        </button>
      </div>

      {/* ── Results Table ── */}
      {searched && results && (
        <div className={styles.resultsSection}>
          <h2 className={styles.resultsTitle}>
            Найдено вариантов: {results.length}
          </h2>
          <div className={styles.table}>
            <div className={styles.tableHeader}>
              <span className={styles.colType}>Тип</span>
              <span className={styles.colRoute}>Маршрут</span>
              <span className={styles.colTime}>Время</span>
              <span className={styles.colPrice}>Цена</span>
              <span className={styles.colAction}></span>
            </div>
            {results.map((r) => (
              <div key={r.id} className={styles.tableRow}>
                <span className={styles.colType}>
                  <span className={styles.typeBadge}>{TYPE_ICONS[r.type]} {r.label}</span>
                </span>
                <span className={styles.colRoute}>{r.route}</span>
                <span className={styles.colTime}>{r.time || "—"}</span>
                <span className={styles.colPrice}>{r.price}</span>
                <span className={styles.colAction}>
                  <button
                    className={cn(styles.actionBtn, !r.canBookDirect && styles.actionStub)}
                    onClick={() => handleAction(r)}
                  >
                    {r.actionLabel}
                  </button>
                </span>
              </div>
            ))}
          </div>
          <p className={styles.disclaimer}>
            * Маршрутки и некоторые автобусы вы можете забронировать с нашей помощью.
            Оставьте заявку — мы поможем с организацией поездки.
          </p>
        </div>
      )}

      {searched && !results && (
        <div className={styles.noResults}>
          <HelpCircle size={32} />
          <p>По вашему запросу ничего не найдено. Попробуйте изменить параметры поиска.</p>
        </div>
      )}
    </div>
  );
}
