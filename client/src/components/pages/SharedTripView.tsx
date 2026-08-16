"use client";

import { useEffect, useMemo, useState } from "react";
import { CalendarDays, Clock3, LockKeyhole, MapPin, Route } from "lucide-react";
import { useTranslation } from "react-i18next";
import { api } from "@/lib/apiClient";
import styles from "./SharedTripView.module.scss";

type SharedStop = {
  id: string;
  day: number;
  time: string;
  name: string;
  description: string;
  coordinates: [number, number];
  type: string;
  city?: string | null;
  region?: string | null;
  estimatedDurationMinutes?: number | null;
};

type SharedTripPayload = {
  readOnly: true;
  expiresAt: string;
  trip: {
    id: string;
    name: string;
    description: string;
    startDate: string | null;
    endDate: string | null;
    updatedAt: string;
  };
  route: {
    stops: SharedStop[];
    legs: Array<{
      fromStopId: string;
      toStopId: string;
      mode: string;
      duration: string;
      distance: string;
      via?: string | null;
    }>;
  };
  calendar: Array<{ date: string; type: string; title: string; time: string | null }>;
};

function dateRange(start: string | null, end: string | null, locale: string): string | null {
  if (!start && !end) return null;
  const format = (value: string) => {
    const date = new Date(`${value.slice(0, 10)}T12:00:00`);
    return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric" }).format(date);
  };
  if (start && end) return `${format(start)} — ${format(end)}`;
  return format(start ?? end!);
}

export function SharedTripView({ token }: { token: string }) {
  const { t, i18n } = useTranslation();
  const [data, setData] = useState<SharedTripPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setMissing(false);
    api.get<SharedTripPayload>(`/trips/shared/${encodeURIComponent(token)}`, { skipAuth: true, retry: true })
      .then((payload) => {
        if (alive) setData(payload);
      })
      .catch(() => {
        if (alive) setMissing(true);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => { alive = false; };
  }, [token]);

  const groupedStops = useMemo(() => {
    const groups = new Map<number, SharedStop[]>();
    for (const stop of data?.route.stops ?? []) {
      const rows = groups.get(stop.day) ?? [];
      rows.push(stop);
      groups.set(stop.day, rows);
    }
    return [...groups.entries()].sort(([a], [b]) => a - b);
  }, [data]);

  if (loading) return <div className={styles.state}>{t("sharedTrip.loading")}</div>;
  if (missing || !data) {
    return (
      <div className={styles.state}>
        <LockKeyhole size={28} />
        <h1>{t("sharedTrip.notFoundTitle")}</h1>
        <p>{t("sharedTrip.notFoundText")}</p>
      </div>
    );
  }

  const range = dateRange(data.trip.startDate, data.trip.endDate, i18n.language);

  return (
    <article className={styles.root}>
      <header className={styles.hero}>
        <div className={styles.readOnlyBadge}><LockKeyhole size={14} />{t("sharedTrip.readOnly")}</div>
        <h1>{data.trip.name}</h1>
        {data.trip.description && <p>{data.trip.description}</p>}
        <div className={styles.meta}>
          {range && <span><CalendarDays size={15} />{range}</span>}
          <span><Route size={15} />{t("sharedTrip.stops", { count: data.route.stops.length })}</span>
        </div>
      </header>

      <div className={styles.notice}>{t("sharedTrip.notice")}</div>

      {groupedStops.length === 0 ? (
        <div className={styles.state}>{t("sharedTrip.empty")}</div>
      ) : (
        <div className={styles.days}>
          {groupedStops.map(([day, stops]) => (
            <section className={styles.day} key={day}>
              <h2>{t("sharedTrip.day", { day })}</h2>
              <div className={styles.timeline}>
                {stops.map((stop, index) => (
                  <div className={styles.stop} key={stop.id}>
                    <div className={styles.index}>{index + 1}</div>
                    <div className={styles.stopBody}>
                      <div className={styles.stopTop}>
                        <h3>{stop.name}</h3>
                        {stop.time && <span><Clock3 size={14} />{stop.time.slice(0, 5)}</span>}
                      </div>
                      {(stop.city || stop.region) && (
                        <p className={styles.location}><MapPin size={14} />{[stop.city, stop.region].filter(Boolean).join(", ")}</p>
                      )}
                      {stop.description && <p className={styles.description}>{stop.description}</p>}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </article>
  );
}
