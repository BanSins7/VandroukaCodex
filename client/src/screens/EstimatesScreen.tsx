"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslation } from "react-i18next";
import {
  DollarSign, AlertCircle,
  MapPin, Sparkles, ArrowUpDown, ArrowUp, ArrowDown,
} from "lucide-react";
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, BarChart, Bar, XAxis, YAxis, CartesianGrid } from "recharts";
import { Button, Badge, Avatar } from "../components/ui";
import { PDFPreview } from "../components/PDFPreview";
import { useActivitiesStore } from "../store/activitiesStore";
import { useRouteStore } from "../store/routeStore";
import { useTripsStore } from "../store/tripsStore";
import { useAuthStore } from "../store/authStore";
import { showToast } from "../lib/toast";
import { cn, formatCurrency } from "../lib/utils";
import { PaymentHistory } from "../components/PaymentHistory";
import { ExportMenu } from "../components/ExportMenu";
import styles from "./EstimatesScreen.module.scss";

// ── Constants ─────────────────────────────────────────────────────────────────

const CATEGORY_COLOR_VARS: Record<string, string> = {
  transport:     "--c-cat-transport",
  accommodation: "--c-cat-stay",
  food:          "--c-cat-food",
  activities:    "--c-cat-fun",
};

function getCategoryColor(cat: string): string {
  const varName = CATEGORY_COLOR_VARS[cat];
  if (!varName) return "#94a3b8";
  if (typeof window === "undefined") return "#94a3b8";
  return getComputedStyle(document.documentElement).getPropertyValue(varName).trim() || "#94a3b8";
}

const CATEGORY_LABELS: Record<string, string> = {
  transport:     "estimates.transport",
  accommodation: "estimates.accommodation",
  food:          "estimates.food",
  activities:    "estimates.activities",
};

// ── Sort types ────────────────────────────────────────────────────────────────

type SortField = "name" | "category" | "cost";
type SortDir = "asc" | "desc";

interface TableRow {
  key: string;
  name: string;
  category: string;
  cost: number | null;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmt(value: number): string {
  return formatCurrency(value);
}

// ── Component ─────────────────────────────────────────────────────────────────

export function EstimatesScreen() {
  const { t } = useTranslation();
  const { selectedActivities } = useRouteStore();
  const { activities: allActivities, fetch: fetchActivities } = useActivitiesStore();
  // Ensure activities are loaded (no-op if already loaded)
  useMemo(() => { if (typeof window !== "undefined") fetchActivities(); }, [fetchActivities]);
  const activeTripId = useTripsStore((s) => s.activeTrip);
  const trips = useTripsStore((s) => s.trips);
  const activeTrip = useTripsStore((s) =>
    s.activeTrip ? s.trips.find((t) => t.id === s.activeTrip) ?? null : null
  );
  const { user } = useAuthStore();
  const router = useRouter();

  const [pdfPreviewOpen, setPdfPreviewOpen] = useState(false);
  const [chartType, setChartType] = useState<"pie" | "bar">("pie");
  const [sortField, setSortField] = useState<SortField>("name");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const hasTrip = trips.length > 0;

  // ── Empty screen ─────────────────────────────────────────────────────────────
  const routeBudget = activeTrip?.route?.budget ?? null;
  const routePoints = activeTrip?.route?.points ?? [];

  const activitiesCost = useMemo(
    () =>
      selectedActivities.reduce((sum, id) => {
        const a = allActivities.find((x) => x.id === id);
        return sum + (a?.price ?? 0);
      }, 0),
    [selectedActivities, allActivities]
  );

  const budgetData = useMemo(() => {
    if (routeBudget) {
      return Object.entries(routeBudget)
        .filter(([key]) => key !== "total" && (routeBudget as any)[key] > 0)
        .map(([key, value]) => ({
          id: key,
          name: t(CATEGORY_LABELS[key] ?? key, key),
          color: getCategoryColor(key),
          value: value as number,
        }));
    }
    if (activitiesCost > 0) {
      return [{ id: "activities", name: t("estimatesExtra.activities", "Активности"), color: getCategoryColor("activities"), value: activitiesCost }];
    }
    return [];
  }, [routeBudget, activitiesCost, t]);

  const totalBudget = routeBudget?.total ?? budgetData.reduce((s, c) => s + c.value, 0);
  const maxVal = Math.max(...budgetData.map((c) => c.value), 1);

  // ── Participants — разбивка по категориям на участника ───────────────────────
  const tripMembers = activeTrip?.members ?? [];
  // After the server fix, owner is included in members with role="organizer".
  // participantCount is simply the total members array length (min 1 for guest/solo).
  const participantCount = Math.max(1, tripMembers.length);
  const memberTransportCosts = activeTrip?.memberTransportCosts ?? {};
  const hasPerMemberCosts = Object.keys(memberTransportCosts).length > 0;

  const getParticipantBreakdown = (userId: string) => {
    if (!routeBudget) return null;
    const n = participantCount;
    const perMemberTransport = hasPerMemberCosts
      ? (memberTransportCosts[userId] ?? Math.ceil((routeBudget.transport ?? 0) / n))
      : Math.ceil((routeBudget.transport ?? 0) / n);
    return {
      transport:     perMemberTransport,
      accommodation: Math.ceil((routeBudget.accommodation ?? 0) / n),
      food:          Math.ceil((routeBudget.food          ?? 0) / n),
      activities:    Math.ceil((routeBudget.activities    ?? 0) / n),
    };
  };

  const perPerson = totalBudget > 0
    ? (routeBudget
        ? Object.values(getParticipantBreakdown(user?.id ?? "me") ?? {}).reduce((s, v) => s + v, 0)
        : Math.ceil(totalBudget / participantCount))
    : 0;

  const participants = useMemo(() => {
    return tripMembers.map((m) => {
      const isCurrentUser = m.id === (user?.id ?? "me");
      const breakdown = getParticipantBreakdown(m.id);
      const share = breakdown ? Object.values(breakdown).reduce((s, v) => s + v, 0) : perPerson;
      return {
        id: m.id,
        name: isCurrentUser ? (user?.name ?? m.name) : m.name,
        avatar: m.avatar ?? `https://api.dicebear.com/7.x/avataaars/svg?seed=${m.email}`,
        share,
        role: m.role,
        breakdown,
      };
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, tripMembers, perPerson, routeBudget, memberTransportCosts, hasPerMemberCosts, t]);

  // ── Table rows ────────────────────────────────────────────────────────────────
  const tableRows = useMemo((): TableRow[] => {
    if (routePoints.length > 0) {
      return routePoints.map((p, i) => ({
        key: `rp-${i}`,
        name: p.name,
        category: p.category ?? t("estimates.placeFallback"),
        cost: p.estimatedCost ?? null,
      }));
    }
    return selectedActivities
      .map((id) => {
        const a = allActivities.find((x) => x.id === id);
        if (!a) return null;
        return { key: id, name: a.name, category: a.category, cost: a.price };
      })
      .filter(Boolean) as TableRow[];
  }, [routePoints, selectedActivities]);

  const sortedRows = useMemo(() => {
    return [...tableRows].sort((a, b) => {
      let cmp = 0;
      if (sortField === "name") cmp = a.name.localeCompare(b.name, "ru");
      else if (sortField === "category") cmp = a.category.localeCompare(b.category, "ru");
      else if (sortField === "cost") cmp = (a.cost ?? -1) - (b.cost ?? -1);
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [tableRows, sortField, sortDir]);

  const rowsTotal = useMemo(
    () => tableRows.reduce((s, r) => s + (r.cost ?? 0), 0),
    [tableRows]
  );

  if (!hasTrip) {
    return (
      <div className={styles.emptyScreen}>
        <div className={styles.emptyScreenInner}>
          <div className={styles.emptyScreenIcon}>
            <DollarSign size={32} />
          </div>
          <h1 className={styles.emptyScreenTitle}>
            {t("estimatesExtra.noTripTitle", "Смета появится вместе с первой поездкой")}
          </h1>
          <p className={styles.emptyScreenText}>
            {t("estimatesExtra.noTripText", "Создайте поездку, опишите маршрут AI-гиду — и бюджет рассчитается автоматически.")}
          </p>
          <Button onClick={() => router.push("/dashboard/chat")} leftIcon={<Sparkles size={16} />}>
            {t("estimatesExtra.startTrip", "Начать поездку")}
          </Button>
        </div>
      </div>
    );
  }

  // ── Data ──────────────────────────────────────────────────────────────────────

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDir("asc");
    }
  };

  const SortIcon = ({ field }: { field: SortField }) => {
    if (sortField !== field) return <ArrowUpDown size={12} className={styles.sortIcon} />;
    return sortDir === "asc"
      ? <ArrowUp size={12} className={styles.sortIconActive} />
      : <ArrowDown size={12} className={styles.sortIconActive} />;
  };

  const hasData = budgetData.length > 0;
  const hasRouteOrActivities = routePoints.length > 0 || selectedActivities.length > 0;

  // ── Render ────────────────────────────────────────────────────────────────────
  return (
    <div className={styles.screen}>
      {/* Header */}
      <div className={styles.header}>
        <div className={styles.headerInfo}>
          <h1>{t("estimatesExtra.title", "Смета путешествия")}</h1>
          <p>
            {activeTrip?.route
              ? `${t("estimatesExtra.routePrefix", "Маршрут:")} ${activeTrip.route.destination}`
              : t("estimatesExtra.buildRouteHint", "Постройте маршрут в чате с AI-гидом — смета сформируется автоматически")}
          </p>
        </div>
        <div className={styles.headerActions}>
          <ExportMenu
            route={activeTrip?.route ?? null}
            activities={tableRows.map(r => ({
              name: r.name,
              category: r.category,
              price: r.cost ?? 0,
            }))}
            tripId={activeTrip?.id}
            tripName={activeTrip?.name}
            totalBudget={totalBudget}
            onPreview={handlePreviewPDF}
          />
        </div>
      </div>

      {/* No data banner */}
      {!hasData && (
        <div className={styles.noRouteBanner}>
          <AlertCircle size={16} />
          <span>{t("estimatesExtra.noRouteHint", "Опишите поездку AI-гиду в чате или добавьте активности в планировщике — бюджет рассчитается автоматически.")}</span>
          <Button size="sm" variant="ghost" leftIcon={<MapPin size={14} />} onClick={() => router.push("/dashboard/chat")}>
            {t("estimatesExtra.openChat", "Открыть чат")}
          </Button>
        </div>
      )}

      {/* Summary cards */}
      {hasData && (
        <div className={styles.summaryGrid}>
          <div className={styles.summaryCard}>
            <div className={styles.summaryLabel}>{t("estimatesExtra.totalBudget", "Общий бюджет")}</div>
            <div className={styles.summaryValue}>{totalBudget > 0 ? fmt(totalBudget) : "—"}</div>
            <div className={styles.summaryMeta}>
              {routePoints.length > 0
                ? `${routePoints.length} ${t("trips.points", "точек маршрута")}`
                : selectedActivities.length > 0
                ? `${selectedActivities.length} ${t("planner.activities", "активностей")}`
                : t("estimatesExtra.noData", "нет данных")}
            </div>
          </div>
          <div className={styles.summaryCard}>
            <div className={styles.summaryLabel}>{t("estimatesExtra.perPerson", "На человека")}</div>
            <div className={styles.summaryValue}>{perPerson > 0 ? fmt(perPerson) : "—"}</div>
            <div className={styles.summaryMeta}>
              {participantCount} {t("trips.participants", "участников")} · {hasPerMemberCosts ? t("estimatesExtra.citySplit", "по городам отправления") : t("estimatesExtra.equalSplit", "равное деление")}
            </div>
          </div>
          <div className={styles.summaryCard}>
            <div className={styles.summaryLabel}>{t("estimatesExtra.duration", "Длительность")}</div>
            <div className={styles.summaryValue}>{activeTrip?.route?.totalDuration ?? "—"}</div>
            <div className={styles.summaryMeta}>{activeTrip?.route ? t("estimatesExtra.byAI", "по маршруту AI") : t("estimatesExtra.noRoute", "нет маршрута")}</div>
          </div>
        </div>
      )}

      {/* Chart + participants */}
      {hasData && (
        <div className={styles.twoCol}>
          <section className={styles.section}>
            <div className={styles.sectionHeaderRow}>
              <h2>{t("estimatesExtra.budgetChart", "Распределение бюджета")}</h2>
              <div className={styles.chartToggle}>
                <button
                  type="button"
                  className={cn(styles.chartToggleBtn, chartType === "pie" && styles.active)}
                  onClick={() => setChartType("pie")}
                >
                  {t("estimatesExtra.pie", "Круговая")}
                </button>
                <button
                  type="button"
                  className={cn(styles.chartToggleBtn, chartType === "bar" && styles.active)}
                  onClick={() => setChartType("bar")}
                >
                  {t("estimatesExtra.bar", "Столбчатая")}
                </button>
              </div>
            </div>

            <div className={styles.chartCard}>
              <div className={styles.pieChartContainer}>
                <ResponsiveContainer width="100%" height={260}>
                  {chartType === "pie" ? (
                    <PieChart>
                      <Pie
                        data={budgetData}
                        cx="50%"
                        cy="50%"
                        innerRadius={55}
                        outerRadius={95}
                        paddingAngle={3}
                        dataKey="value"
                      >
                        {budgetData.map((entry, i) => (
                          <Cell key={i} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(v: number) => [fmt(v), ""]}
                        contentStyle={{
                          background: "var(--c-surface)",
                          border: "1px solid var(--c-border)",
                          borderRadius: "8px",
                          padding: "8px 12px",
                          color: "var(--c-text)",
                        }}
                      />
                    </PieChart>
                  ) : (
                    <BarChart data={budgetData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--c-border)" />
                      <XAxis dataKey="name" tick={{ fontSize: 11, fill: "var(--c-text-subtle)" }} />
                      <YAxis tick={{ fontSize: 11, fill: "var(--c-text-subtle)" }} tickFormatter={(v) => `${v}`} />
                      <Tooltip
                        formatter={(v: number) => [fmt(v), t("estimates.chartTooltipSum")]}
                        contentStyle={{
                          background: "var(--c-surface)",
                          border: "1px solid var(--c-border)",
                          borderRadius: "8px",
                          color: "var(--c-text)",
                        }}
                      />
                      <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                        {budgetData.map((entry, i) => (
                          <Cell key={i} fill={entry.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  )}
                </ResponsiveContainer>
              </div>

              <div className={styles.categoryList}>
                {budgetData.map((cat) => (
                  <div key={cat.id} className={styles.categoryRow}>
                    <span
                      className={styles.categoryDot}
                      style={{ ["--dot-color" as string]: cat.color }}
                    />
                    <div className={styles.categoryBody}>
                      <div className={styles.categoryName}>{cat.name}</div>
                      <div className={styles.categoryBar}>
                        <div
                          className={styles.categoryFill}
                          style={{
                            ["--fill-width" as string]: `${(cat.value / maxVal) * 100}%`,
                            ["--fill-color" as string]: cat.color,
                          }}
                        />
                      </div>
                    </div>
                    <div className={styles.categoryValue}>{fmt(cat.value)}</div>
                  </div>
                ))}
              </div>
            </div>
          </section>

          <section className={styles.section}>
            <h2>{t("estimatesExtra.byParticipants", "Расходы по участникам")}</h2>
            <div className={styles.userList}>
              {participants.map((p) => (
                <div key={p.id} className={styles.userRow}>
                  <div className={styles.userTop}>
                    <div className={styles.userAvatar}>
                      <Avatar src={p.avatar} name={p.name} alt={p.name} size="md" />
                    </div>
                    <div className={styles.userName}>
                      {p.name}
                      {p.role === "organizer" && (
                        <span className={styles.organizerBadge}>{t("groupsExtra.organizer", "орг.")}</span>
                      )}
                    </div>
                    <div className={styles.userAmount}>
                      {p.share > 0 ? fmt(p.share) : "—"}
                    </div>
                  </div>
                  {totalBudget > 0 && (
                    <div className={styles.userProgress}>
                      <div
                        className={styles.userProgressFill}
                        style={{
                          ["--progress-width" as string]: `${Math.min(
                            (p.share / totalBudget) * 100 * participantCount,
                            100
                          )}%`,
                        }}
                      />
                    </div>
                  )}
                  {p.breakdown && p.share > 0 && (
                    <div className={styles.userBreakdown}>
                      {(Object.entries(p.breakdown) as [string, number][])
                        .filter(([, v]) => v > 0)
                        .map(([cat, v]) => (
                          <span key={cat} className={styles.breakdownItem}>
                            <span className={styles.breakdownDot} style={{ ["--dot-color" as string]: getCategoryColor(cat) }} />
                            {t(CATEGORY_LABELS[cat] ?? cat, cat)}: {fmt(v)}
                          </span>
                        ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
            {participantCount > 1 && (
              <p className={styles.splitNote}>
                {hasPerMemberCosts
                  ? t("estimatesExtra.splitNoteCity", "Транспорт рассчитан по городам отправления. Остальные расходы делятся поровну.")
                  : t("estimatesExtra.splitNote", "Бюджет разделён поровну между {{count}} участниками.", { count: participantCount })}
              </p>
            )}
          </section>
        </div>
      )}

      {/* Sortable table */}
      {hasRouteOrActivities && (
        <section className={styles.section}>
          <h2>{t("estimatesExtra.details", "Детализация")}</h2>
          <div className={styles.tableWrapper}>
            <table className={styles.table}>
              <thead className={styles.tableHead}>
                <tr>
                  <th>
                    <button
                      type="button"
                      className={styles.sortBtn}
                      onClick={() => handleSort("name")}
                    >
                      {t("estimatesExtra.name", "Название")} <SortIcon field="name" />
                    </button>
                  </th>
                  <th>
                    <button
                      type="button"
                      className={styles.sortBtn}
                      onClick={() => handleSort("category")}
                    >
                      {t("estimatesExtra.category", "Категория")} <SortIcon field="category" />
                    </button>
                  </th>
                  <th className={styles.thRight}>
                    <button
                      type="button"
                      className={cn(styles.sortBtn, styles.sortBtnRight)}
                      onClick={() => handleSort("cost")}
                    >
                      {t("estimatesExtra.cost", "Стоимость")} <SortIcon field="cost" />
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody className={styles.tableBody}>
                {sortedRows.map((row) => (
                  <tr key={row.key}>
                    <td className={styles.itemName}>{row.name}</td>
                    <td>
                      <Badge tone="neutral" size="sm">{row.category}</Badge>
                    </td>
                    <td className={cn(styles.itemPrice, styles.tdRight)}>
                      {row.cost != null && row.cost > 0 ? fmt(row.cost) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
              {rowsTotal > 0 && (
                <tfoot>
                  <tr className={styles.totalRow}>
                    <td colSpan={2}><strong>{t("estimatesExtra.total", "Итого")}</strong></td>
                    <td className={styles.tdRight}><strong>{fmt(rowsTotal)}</strong></td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </section>
      )}

      {/* Payment history */}
      {activeTrip && (
        <section className={styles.section}>
          <PaymentHistory tripId={activeTrip.id} />
        </section>
      )}

      <PDFPreview
        isOpen={pdfPreviewOpen}
        onClose={() => setPdfPreviewOpen(false)}
        route={activeTrip?.route ?? null}
      />
    </div>
  );

  function handlePreviewPDF() {
    if (!activeTrip?.route) return showToast.error(t("estimates.buildRouteFirst"));
    setPdfPreviewOpen(true);
  }
}
