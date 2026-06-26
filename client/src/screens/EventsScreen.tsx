"use client";

import { useDeferredValue, useState } from "react";
import { CalendarDays, ExternalLink, MapPin, Plus, Search } from "lucide-react";
import { useTranslation } from "react-i18next";
import { TOURISM_EVENTS_2026 } from "@/data/tourismEvents";
import { downloadICS } from "@/lib/calendarExport";
import styles from "./EventsScreen.module.scss";

const dateFormatter = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "long",
  year: "numeric",
});

export function EventsScreen() {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const [region, setRegion] = useState("all");
  const deferredQuery = useDeferredValue(query.trim().toLowerCase());
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const regions = Array.from(new Set(TOURISM_EVENTS_2026.map((event) => event.region)));
  const events = TOURISM_EVENTS_2026.filter((event) => {
    const end = new Date(`${event.endDate ?? event.startDate}T23:59:59`);
    const matchesRegion = region === "all" || event.region === region;
    const haystack = `${event.title} ${event.location} ${event.region}`.toLowerCase();
    return end >= today && matchesRegion && (!deferredQuery || haystack.includes(deferredQuery));
  });

  return (
    <main className={styles.screen}>
      <header className={styles.hero}>
        <div>
          <span className={styles.eyebrow}><CalendarDays size={15} /> {t("events.label", "Афиша")}</span>
          <h1>{t("events.title", "Календарь событий")}</h1>
          <p>{t("events.subtitle", "Проверенные идеи для поездок по Беларуси с ссылками на официальные источники.")}</p>
        </div>
        <a href="https://belarus.travel/events" target="_blank" rel="noreferrer" className={styles.officialLink}>
          {t("events.fullCalendar", "Полный официальный календарь")} <ExternalLink size={15} />
        </a>
      </header>

      <section className={styles.filters} aria-label={t("events.filters", "Фильтры событий")}>
        <label className={styles.search}>
          <Search size={16} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("events.search", "Событие или город")}
          />
        </label>
        <select value={region} onChange={(event) => setRegion(event.target.value)} aria-label={t("events.region", "Регион")}>
          <option value="all">{t("events.allRegions", "Все регионы")}</option>
          {regions.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
      </section>

      <section className={styles.grid}>
        {events.map((event) => {
          const start = new Date(`${event.startDate}T12:00:00`);
          const end = event.endDate ? new Date(`${event.endDate}T12:00:00`) : null;
          return (
            <article key={event.id} className={styles.card}>
              <div className={styles.dateBlock}>
                <strong>{start.getDate()}</strong>
                <span>{start.toLocaleDateString("ru-RU", { month: "short" })}</span>
              </div>
              <div className={styles.cardBody}>
                <div className={styles.cardMeta}>
                  {dateFormatter.format(start)}
                  {end ? ` - ${dateFormatter.format(end)}` : ""}
                </div>
                <h2>{event.title}</h2>
                <p>{event.description}</p>
                <span className={styles.location}><MapPin size={14} /> {event.location}</span>
                <div className={styles.actions}>
                  <button
                    type="button"
                    onClick={() => downloadICS([{
                      title: event.title,
                      description: `${event.description}\n${event.source}`,
                      location: event.location,
                      startDate: start,
                      durationMinutes: end
                        ? Math.max(60, Math.round((end.getTime() - start.getTime()) / 60000) + 1440)
                        : 180,
                    }], `${event.id}.ics`)}
                  >
                    <Plus size={14} /> {t("events.addCalendar", "В календарь")}
                  </button>
                  <a href={event.source} target="_blank" rel="noreferrer">
                    {t("events.source", "Источник")} <ExternalLink size={13} />
                  </a>
                </div>
              </div>
            </article>
          );
        })}
      </section>

      {events.length === 0 && (
        <div className={styles.empty}>{t("events.empty", "По выбранным фильтрам событий не найдено.")}</div>
      )}

      <p className={styles.disclaimer}>
        {t("events.disclaimer", "Программа и время могут меняться. Перед поездкой откройте официальный источник.")}
      </p>
    </main>
  );
}
