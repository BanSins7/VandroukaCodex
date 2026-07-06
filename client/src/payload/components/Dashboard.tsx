"use client";

import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import "@/i18n/config";

interface Stats {
  totalUsers: number;
  verifiedUsers: number;
  bannedUsers: number;
  totalTrips: number;
  flaggedTrips: number;
  totalBookings: number;
  pendingBookings: number;
  totalMessages: number;
  subscriptions: {
    FREE: number;
    PAID: number;
    ESCORT: number;
  };
}

function StatCard({
  title,
  value,
  subtitle,
  color = "#2563EB",
  icon,
}: {
  title: string;
  value: number | string;
  subtitle?: string;
  color?: string;
  icon: string;
}) {
  return (
    <div
      style={{
        background: "var(--theme-bg)",
        border: "1px solid var(--theme-border-color)",
        borderRadius: "12px",
        padding: "20px 24px",
        display: "flex",
        flexDirection: "column",
        gap: "8px",
        position: "relative",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: "3px",
          background: color,
          borderRadius: "12px 12px 0 0",
        }}
      />
      <div style={{ fontSize: "24px" }} aria-hidden="true">{icon}</div>
      <div
        style={{
          fontSize: "32px",
          fontWeight: 700,
          color: "var(--theme-text)",
          lineHeight: 1,
        }}
      >
        {value}
      </div>
      <div style={{ fontSize: "14px", color: "var(--theme-text-dim)", fontWeight: 500 }}>
        {title}
      </div>
      {subtitle && (
        <div style={{ fontSize: "12px", color: color, fontWeight: 500 }}>
          {subtitle}
        </div>
      )}
    </div>
  );
}

export default function Dashboard() {
  const { t } = useTranslation();
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function fetchStats() {
      try {
        const res = await fetch("/api/admin/stats");
        if (!res.ok) throw new Error(t("adminDashboard.loadError"));
        const data = await res.json();
        setStats(data);
      } catch (err) {
        setError(err instanceof Error ? err.message : t("adminDashboard.error"));
      } finally {
        setLoading(false);
      }
    }
    fetchStats();
  }, [t]);

  return (
    <div style={{ padding: "32px", maxWidth: "1200px" }}>
      {/* Заголовок */}
      <div style={{ marginBottom: "32px" }}>
        <h1
          style={{
            fontSize: "28px",
            fontWeight: 700,
            color: "var(--theme-text)",
            margin: 0,
            marginBottom: "8px",
          }}
        >
          {t("adminDashboard.title")}
        </h1>
        <p style={{ color: "var(--theme-text-dim)", margin: 0, fontSize: "15px" }}>
          {t("adminDashboard.subtitle")}
        </p>
      </div>

      {loading && (
        <div style={{ color: "var(--theme-text-dim)", fontSize: "15px" }}>
          {t("adminDashboard.loading")}
        </div>
      )}

      {error && (
        <div
          style={{
            background: "#fef2f2",
            border: "1px solid #fecaca",
            borderRadius: "8px",
            padding: "16px",
            color: "#dc2626",
            marginBottom: "24px",
          }}
          role="alert"
        >
          ⚠️ {error}
        </div>
      )}

      {stats && (
        <>
          {/* Пользователи */}
          <section aria-labelledby="users-heading">
            <h2
              id="users-heading"
              style={{
                fontSize: "13px",
                fontWeight: 600,
                textTransform: "uppercase",
                letterSpacing: "0.08em",
                color: "var(--theme-text-dim)",
                marginBottom: "16px",
                marginTop: 0,
              }}
            >
              {t("adminDashboard.users")}
            </h2>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))",
                gap: "16px",
                marginBottom: "32px",
              }}
            >
              <StatCard
                icon="👥"
                title={t("adminDashboard.totalUsers")}
                value={stats.totalUsers}
                color="#2563EB"
              />
              <StatCard
                icon="✅"
                title={t("adminDashboard.verifiedUsers")}
                value={stats.verifiedUsers}
                subtitle={t("adminDashboard.percentOfAll", { percent: Math.round((stats.verifiedUsers / (stats.totalUsers || 1)) * 100) })}
                color="#16a34a"
              />
              <StatCard
                icon="🚫"
                title={t("adminDashboard.bannedUsers")}
                value={stats.bannedUsers}
                color="#dc2626"
              />
            </div>
          </section>

          {/* Подписки */}
          <section aria-labelledby="subs-heading">
            <h2
              id="subs-heading"
              style={{
                fontSize: "13px",
                fontWeight: 600,
                textTransform: "uppercase",
                letterSpacing: "0.08em",
                color: "var(--theme-text-dim)",
                marginBottom: "16px",
                marginTop: 0,
              }}
            >
              {t("adminDashboard.subscriptions")}
            </h2>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))",
                gap: "16px",
                marginBottom: "32px",
              }}
            >
              <StatCard
                icon="🆓"
                title={t("adminDashboard.free")}
                value={stats.subscriptions.FREE}
                color="#6B7280"
              />
              <StatCard
                icon="💙"
                title={t("adminDashboard.paidMonthly")}
                value={stats.subscriptions.PAID}
                color="#2563EB"
              />
              <StatCard
                icon="💜"
                title={t("adminDashboard.escortMonthly")}
                value={stats.subscriptions.ESCORT}
                subtitle={t("adminDashboard.monthlyRevenue", { amount: stats.subscriptions.ESCORT * 33 })}
                color="#8B5CF6"
              />
            </div>
          </section>

          {/* Контент */}
          <section aria-labelledby="content-heading">
            <h2
              id="content-heading"
              style={{
                fontSize: "13px",
                fontWeight: 600,
                textTransform: "uppercase",
                letterSpacing: "0.08em",
                color: "var(--theme-text-dim)",
                marginBottom: "16px",
                marginTop: 0,
              }}
            >
              {t("adminDashboard.content")}
            </h2>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))",
                gap: "16px",
                marginBottom: "32px",
              }}
            >
              <StatCard
                icon="🗺️"
                title={t("adminDashboard.trips")}
                value={stats.totalTrips}
                color="#0891b2"
              />
              <StatCard
                icon="🚩"
                title={t("adminDashboard.flagged")}
                value={stats.flaggedTrips}
                color="#f59e0b"
              />
              <StatCard
                icon="🎫"
                title={t("adminDashboard.bookings")}
                value={stats.totalBookings}
                color="#7c3aed"
              />
              <StatCard
                icon="⏳"
                title={t("adminDashboard.pendingBookings")}
                value={stats.pendingBookings}
                color="#ea580c"
              />
              <StatCard
                icon="💬"
                title={t("adminDashboard.chatMessages")}
                value={stats.totalMessages}
                color="#0284c7"
              />
            </div>
          </section>

          {/* Быстрые ссылки */}
          <section aria-labelledby="links-heading">
            <h2
              id="links-heading"
              style={{
                fontSize: "13px",
                fontWeight: 600,
                textTransform: "uppercase",
                letterSpacing: "0.08em",
                color: "var(--theme-text-dim)",
                marginBottom: "16px",
                marginTop: 0,
              }}
            >
              {t("adminDashboard.quickActions")}
            </h2>
            <div style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}>
              {[
                { href: "/admin/collections/app-users", label: t("adminDashboard.manageUsers"), icon: "👥" },
                { href: "/admin/collections/subscriptions", label: t("adminDashboard.subscriptions"), icon: "💳" },
                { href: "/admin/collections/app-trips", label: t("adminDashboard.tripsLink"), icon: "🗺️" },
                { href: "/admin/collections/app-bookings", label: t("adminDashboard.bookingsLink"), icon: "🎫" },
                { href: "/admin/collections/app-messages", label: t("adminDashboard.moderateChats"), icon: "💬" },
                { href: "/admin/collections/blog-posts", label: t("adminDashboard.blogPosts"), icon: "📝" },
              ].map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    padding: "10px 16px",
                    background: "var(--theme-bg)",
                    border: "1px solid var(--theme-border-color)",
                    borderRadius: "8px",
                    color: "var(--theme-text)",
                    textDecoration: "none",
                    fontSize: "14px",
                    fontWeight: 500,
                    transition: "border-color 0.15s",
                  }}
                  onMouseEnter={(e) => {
                    (e.currentTarget as HTMLAnchorElement).style.borderColor = "#2563EB";
                  }}
                  onMouseLeave={(e) => {
                    (e.currentTarget as HTMLAnchorElement).style.borderColor =
                      "var(--theme-border-color)";
                  }}
                >
                  <span aria-hidden="true">{link.icon}</span>
                  {link.label}
                </a>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
