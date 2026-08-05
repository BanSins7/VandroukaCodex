"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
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

type Range = "7d" | "30d" | "90d" | "365d" | "all";
type Overview = {
  totals: Record<string, number>;
  timeline: Array<Record<string, string | number>>;
  distributions: {
    tripModes: Array<{ label: string; value: number }>;
    catalogCategories: Array<{ label: string; value: number }>;
  };
  queue: Record<string, number | null>;
};
type Product = {
  status: "configured" | "unavailable" | "not-configured";
  notice: string;
  activity?: { dau: number; wau: number; mau: number; visitors: number };
  funnel?: Array<{ event: string; users: number }>;
  retention?: { d1: number | null; d7: number | null; d30: number | null };
  sources?: Array<{ source: string; users: number }>;
};

const COLORS = ["#2563eb", "#7c3aed", "#0891b2", "#16a34a", "#f59e0b", "#db2777"];

function Card({ title, value, note }: { title: string; value: string | number; note?: string }) {
  return <article className="vandrouka-stat-card"><strong>{value}</strong><span>{title}</span>{note && <small>{note}</small>}</article>;
}

function Distribution({ title, rows, emptyLabel }: { title: string; rows: Array<{ label: string; value: number }>; emptyLabel: string }) {
  const total = rows.reduce((sum, row) => sum + row.value, 0);
  return <article className="vandrouka-distribution-card"><h3>{title}</h3>{rows.length === 0
    ? <p>{emptyLabel}</p>
    : rows.map((row) => <div key={row.label}><span>{row.label || "Не указан"}</span><strong>{row.value}</strong><i style={{ width: `${total ? (row.value / total) * 100 : 0}%` }} /></div>)}</article>;
}

export default function Dashboard() {
  // The operational admin is intentionally Russian-first and must not inherit
  // the public site's remembered locale or the browser language.
  const { t } = useTranslation("translation", { lng: "ru" });
  const [range, setRange] = useState<Range>("30d");
  const [overview, setOverview] = useState<Overview | null>(null);
  const [product, setProduct] = useState<Product | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setError("");
    fetch(`/api/admin/overview?range=${range}`, { signal: controller.signal }).then((response) => {
        if (!response.ok) throw new Error(t("adminDashboard.loadError"));
        return response.json() as Promise<Overview>;
      }).then(setOverview).catch((caught) => {
        if (caught instanceof Error && caught.name !== "AbortError") setError(caught.message);
      });
    fetch(`/api/admin/analytics/product?range=${range}`, { signal: controller.signal }).then((response) => {
        if (!response.ok) throw new Error(t("adminDashboard.analyticsError"));
        return response.json() as Promise<Product>;
      }).then(setProduct).catch((caught) => {
        if (caught instanceof Error && caught.name !== "AbortError") setProduct({ status: "unavailable", notice: t("adminDashboard.analyticsError") });
      });
    return () => controller.abort();
  }, [range, t]);

  const verifiedPercent = useMemo(() => overview?.totals.users
    ? Math.round((overview.totals.verified_users / overview.totals.users) * 100) : 0, [overview]);

  return <main className="vandrouka-admin-page">
    <header className="vandrouka-admin-heading">
      <div><h1>{t("adminDashboard.title")}</h1><p>{t("adminDashboard.subtitleLive")}</p></div>
      <label>{t("adminDashboard.period")}<select value={range} onChange={(event) => setRange(event.target.value as Range)}>
        <option value="7d">7</option><option value="30d">30</option><option value="90d">90</option><option value="365d">365</option><option value="all">{t("adminDashboard.allTime")}</option>
      </select></label>
    </header>

    {error && <div className="vandrouka-admin-error" role="alert">{error}</div>}
    {!overview && !error && <p>{t("adminDashboard.loading")}</p>}

    {overview && <>
      <section><h2>{t("adminDashboard.platform")}</h2><div className="vandrouka-stat-grid">
        <Card title={t("adminDashboard.totalUsers")} value={overview.totals.users} note={t("adminDashboard.newForPeriod", { count: overview.totals.new_users })} />
        <Card title={t("adminDashboard.verifiedUsers")} value={`${verifiedPercent}%`} />
        <Card title={t("adminDashboard.trips")} value={overview.totals.trips} note={t("adminDashboard.newForPeriod", { count: overview.totals.new_trips })} />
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
        <Distribution title={t("adminDashboard.tripsByType")} rows={overview.distributions.tripModes} emptyLabel={t("adminDashboard.noData")} />
      </section>

      <section><h2>{t("adminDashboard.actionQueue")}</h2><div className="vandrouka-stat-grid vandrouka-queue-grid">
        <Card title={t("adminDashboard.pendingBlog")} value={overview.queue.pending_blog ?? "—"} />
        <Card title={t("adminDashboard.openEscort")} value={overview.queue.open_escort ?? "—"} />
        <Card title={t("adminDashboard.moderatedMessages")} value={overview.queue.deleted_messages ?? "—"} />
        <Card title={t("adminDashboard.placesWithoutPhotos")} value={overview.queue.places_without_photos ?? "—"} />
      </div></section>
    </>}

    <section><h2>{t("adminDashboard.productAnalytics")}</h2>
      {product && <div className={`vandrouka-analytics-status is-${product.status}`}><p>{product.notice}</p>
        {product.activity && <div className="vandrouka-stat-grid"><Card title="DAU" value={product.activity.dau} /><Card title="WAU" value={product.activity.wau} /><Card title="MAU" value={product.activity.mau} /><Card title={t("adminDashboard.consentedVisitors")} value={product.activity.visitors} /></div>}
        {product.funnel && <div className="vandrouka-funnel">{product.funnel.map((step) => <div key={step.event}><strong>{step.users}</strong><span>{t(`adminDashboard.funnel.${step.event}`)}</span></div>)}</div>}
        {product.retention && <div className="vandrouka-stat-grid vandrouka-retention"><Card title={t("adminDashboard.d1Retention")} value={product.retention.d1 == null ? "—" : `${product.retention.d1}%`} /><Card title={t("adminDashboard.d7Retention")} value={product.retention.d7 == null ? "—" : `${product.retention.d7}%`} /><Card title={t("adminDashboard.d30Retention")} value={product.retention.d30 == null ? "—" : `${product.retention.d30}%`} /></div>}
        {product.sources && product.sources.length > 0 && <div className="vandrouka-sources"><h3>{t("adminDashboard.trafficSources")}</h3>{product.sources.map((source) => <div key={source.source}><span>{source.source}</span><strong>{source.users}</strong></div>)}</div>}
      </div>}
    </section>

    <section><h2>{t("adminDashboard.quickActions")}</h2><div className="vandrouka-admin-links">
      <Link href="/admin/data?resource=users">{t("adminDashboard.manageUsers")}</Link>
      <Link href="/admin/data?resource=trips">{t("adminDashboard.tripsLink")}</Link>
      <Link href="/admin/data?resource=messages">{t("adminDashboard.moderateChats")}</Link>
      <Link href="/admin/data?resource=catalog">{t("adminDashboard.catalog")}</Link>
      <Link href="/admin/collections/blog-posts">{t("adminDashboard.blogPosts")}</Link>
      <Link href="/admin/collections/participants">{t("adminDashboard.participants")}</Link>
      <Link href="/admin/collections/championships">{t("adminDashboard.championships")}</Link>
      <Link href="/admin/collections/events">{t("adminDashboard.events")}</Link>
      <Link href="/admin/collections/opportunities">{t("adminDashboard.opportunities")}</Link>
      <Link href="/admin/collections/jury-members">{t("adminDashboard.jury")}</Link>
      <Link href="/admin/collections/faq-items">{t("adminDashboard.faq")}</Link>
    </div></section>
  </main>;
}
