"use client";

import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "@payloadcms/ui";
import Link from "next/link";
import {
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import "@/i18n/config";
import { registerMessages } from "@/i18n/messages";
import ru from "@/i18n/locales/ru/translation.json";
import { ROLE_SETS } from "@/admin/rolePolicy";
import { AdminToast, useAdminToast } from "./AdminToast";

type Range = "7d" | "30d" | "90d" | "365d" | "all";
type Overview = {
  period: { start: string; end: string };
  totals: Record<string, number>;
  timeline: Array<Record<string, string | number>>;
  distributions: {
    tripModes: Array<{ label: string; value: number }>;
    catalogCategories: Array<{ label: string; value: number }>;
  };
  queue: Record<string, number | null>;
};

type QuickAction = {
  labelKey: string;
  href: string;
  roles: string[];
};

function formatPeriod(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : new Intl.DateTimeFormat("ru-RU", { timeZone: "Europe/Minsk", day: "2-digit", month: "2-digit", year: "numeric" }).format(date);
}

const COLORS = ["#2563eb", "#7c3aed", "#0891b2", "#16a34a", "#f59e0b", "#db2777"];

const QUICK_ACTIONS: QuickAction[] = [
  { labelKey: "adminDashboard.quickCatalog", href: "/admin/data?resource=catalog", roles: [...ROLE_SETS.content] },
  { labelKey: "adminDashboard.quickEvents", href: "/admin/collections/events", roles: [...ROLE_SETS.content] },
  { labelKey: "adminDashboard.quickBlog", href: "/admin/collections/blog-posts", roles: [...ROLE_SETS.content] },
  { labelKey: "adminDashboard.quickUsers", href: "/admin/data?resource=users", roles: [...ROLE_SETS.operations] },
  { labelKey: "adminDashboard.quickTrips", href: "/admin/data?resource=trips", roles: [...ROLE_SETS.operations] },
  { labelKey: "adminDashboard.quickModeration", href: "/admin/data?resource=messages", roles: [...ROLE_SETS.moderation] },
  { labelKey: "adminDashboard.quickNews", href: "/admin/data?resource=news", roles: [...ROLE_SETS.content] },
  { labelKey: "adminDashboard.quickEscort", href: "/admin/data?resource=escort-requests", roles: [...ROLE_SETS.operations] },
  { labelKey: "adminDashboard.quickPartners", href: "/admin/data?resource=partner-requests", roles: [...ROLE_SETS.content] },
];

// The admin panel is in Russian and is rendered outside AppI18nProvider.
registerMessages("ru", "translation", ru);

function Card({ title, value, note }: { title: string; value: string | number; note?: string }) {
  return <article className="vandrouka-stat-card"><strong>{value}</strong><span>{title}</span>{note && <small>{note}</small>}</article>;
}

function Distribution({ title, rows, emptyLabel, unspecifiedLabel }: { title: string; rows: Array<{ label: string; value: number }>; emptyLabel: string; unspecifiedLabel: string }) {
  const total = rows.reduce((sum, row) => sum + row.value, 0);
  return <article className="vandrouka-distribution-card"><h3>{title}</h3>{rows.length === 0
    ? <p>{emptyLabel}</p>
    : rows.map((row) => <div key={row.label}><span>{row.label || unspecifiedLabel}</span><strong>{row.value}</strong><i style={{ width: `${total ? (row.value / total) * 100 : 0}%` }} /></div>)}</article>;
}

export default function Dashboard() {
  const { t } = useTranslation("translation", { lng: "ru" });
  const { user } = useAuth();
  const role = String((user as { role?: string } | null)?.role ?? "");
  const [range, setRange] = useState<Range>("30d");
  const [overview, setOverview] = useState<Overview | null>(null);
  const [error, setErrorState] = useState("");
  const { toast, showToast, dismissToast } = useAdminToast();
  function setError(message: string) {
    setErrorState(message);
    if (message) showToast(message);
  }

  useEffect(() => {
    const controller = new AbortController();
    setError("");
    fetch(`/api/admin/overview?range=${range}`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(t("adminDashboard.loadError"));
        return response.json() as Promise<Overview>;
      })
      .then(setOverview)
      .catch((caught) => {
        if (caught instanceof Error && caught.name !== "AbortError") setError(caught.message);
      });
    return () => controller.abort();
  }, [range, t]);

  const quickActions = QUICK_ACTIONS.filter((action) => action.roles.includes(role));

  return <main className="vandrouka-admin-page">
    <header className="vandrouka-admin-heading">
      <div><h1>{t("adminDashboard.title")}</h1><p>{t("adminDashboard.operationsSubtitle")}</p></div>
      <label>{t("adminDashboard.period")}<select aria-label={t("adminDashboard.period")} value={range} onChange={(event) => setRange(event.target.value as Range)}>
        <option value="7d">7</option><option value="30d">30</option><option value="90d">90</option><option value="365d">365</option><option value="all">{t("adminDashboard.allTime")}</option>
      </select></label>
    </header>

    <AdminToast toast={toast} onClose={dismissToast} />
    {!overview && !error && <p>{t("adminDashboard.loading")}</p>}

    {overview && <>
      <section className="vandrouka-dashboard-metrics"><div className="vandrouka-stat-grid">
        <Card title={t("adminDashboard.totalUsers")} value={overview.totals.users} note={`+${overview.totals.new_users} · ${formatPeriod(overview.period.start)} — ${formatPeriod(overview.period.end)}`} />
        <Card title={t("adminDashboard.trips")} value={overview.totals.trips} note={`+${overview.totals.new_trips} · ${formatPeriod(overview.period.start)} — ${formatPeriod(overview.period.end)}`} />
        <Card title={t("adminDashboard.chatMessages")} value={overview.totals.messages} note={t("adminDashboard.newForPeriod", { count: overview.totals.new_messages })} />
        <Card title={t("adminDashboard.activePlaces")} value={`${overview.totals.active_catalog}/${overview.totals.catalog}`} note={t("adminDashboard.withPhotos", { count: overview.totals.catalog_with_photos })} />
      </div></section>

      <section className="vandrouka-chart-grid">
        <article className="vandrouka-chart-card"><h2>{t("adminDashboard.activityTimeline")}</h2><div className="vandrouka-chart">
          <ResponsiveContainer width="100%" height="100%"><LineChart data={overview.timeline} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" /><XAxis dataKey="day" tick={{ fontSize: 11 }} /><YAxis allowDecimals={false} tick={{ fontSize: 11 }} /><Tooltip /><Legend />
            <Line type="monotone" dataKey="users" name={t("adminDashboard.users")} stroke="#2563eb" strokeWidth={2} dot={false} />
            <Line type="monotone" dataKey="trips" name={t("adminDashboard.trips")} stroke="#7c3aed" strokeWidth={2} dot={false} />
            <Line type="monotone" dataKey="messages" name={t("adminDashboard.messages")} stroke="#0891b2" strokeWidth={2} dot={false} />
          </LineChart></ResponsiveContainer>
        </div></article>
        <article className="vandrouka-chart-card"><h2>{t("adminDashboard.catalogByCategory")}</h2><div className="vandrouka-chart">
          <ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={overview.distributions.catalogCategories} dataKey="value" nameKey="label" innerRadius={48} outerRadius={82} paddingAngle={2}>
            {overview.distributions.catalogCategories.map((item, index) => <Cell key={item.label} fill={COLORS[index % COLORS.length]} />)}
          </Pie><Tooltip /><Legend /></PieChart></ResponsiveContainer>
        </div></article>
      </section>

      <section className="vandrouka-distribution-grid">
        <Distribution title={t("adminDashboard.tripsByType")} rows={overview.distributions.tripModes} emptyLabel={t("adminDashboard.noData")} unspecifiedLabel={t("adminDashboard.unspecified")} />
      </section>

      <section><h2>{t("adminDashboard.actionQueue")}</h2><div className="vandrouka-stat-grid vandrouka-queue-grid">
        <Card title={t("adminDashboard.pendingBlog")} value={overview.queue.pending_blog ?? "—"} />
        <Card title={t("adminDashboard.openEscort")} value={overview.queue.open_escort ?? "—"} />
        <Card title={t("adminDashboard.moderatedMessages")} value={overview.queue.deleted_messages ?? "—"} />
        <Card title={t("adminDashboard.placesWithoutPhotos")} value={overview.queue.places_without_photos ?? "—"} />
      </div></section>
    </>}

    <section><h2>{t("adminDashboard.quickActions")}</h2><div className="vandrouka-admin-links">
      {quickActions.map((action) => <Link key={action.href} href={action.href}>{t(action.labelKey)}</Link>)}
    </div></section>
  </main>;
}
