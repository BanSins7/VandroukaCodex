"use client";

import { ArrowUpRight, ClipboardList, Crown, Download, FileSpreadsheet, Link2, MapPin, QrCode, Settings2, Trash2, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { useTranslation } from "react-i18next";
import { Avatar, Badge, Button, Input, Loader, Modal, Select, Textarea } from "@/components/ui";
import { DEFAULT_LOCALE, getLocaleFromPath, withLocale } from "@/i18n/locales";
import { toDateInputValue } from "@/lib/dateUtils";
import { showToast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { api, ApiError } from "@/lib/apiClient";
import { useAuthStore } from "@/store/authStore";
import { useTripsStore, type Trip, type TripMember } from "@/store/tripsStore";
import { TripInviteControls } from "./TripInviteControls";
import { QRModal } from "@/components/QRModal";
import { memberStatusLabel } from "./tripGroupMemberUtils";
import { copyShareLink, exportTripRoutePlanToExcel, exportTripRoutePlanToPDF, type TripRoutePlanExport } from "@/lib/pdfExport";
import type { TravelRoute } from "@/lib/ai";
import type { RouteLeg, RouteStop } from "@/types/tripRoute";
import styles from "./TripSettingsView.module.scss";

interface TripSettingsViewProps {
  tripId: string;
}

type SettingsSection = "general" | "participants";

interface ExportBudget {
  currency?: string;
  total_spent?: number;
  participant_totals?: Array<{
    userId: string;
    name: string;
    amount: number;
    categories?: Array<{ categoryId: string; amount: number }>;
  }>;
}

interface TripSettingsForm {
  name: string;
  description: string;
  destination: string;
  startDate: string;
  endDate: string;
  workspaceMode: "solo" | "group";
}

function SettingsRow({
  label,
  description,
  children,
  stacked,
  wide,
}: {
  label: string;
  description?: string;
  children: ReactNode;
  stacked?: boolean;
  wide?: boolean;
}) {
  return (
    <div className={stacked ? `${styles.settingRow} ${styles.settingRowStacked}` : styles.settingRow}>
      <div className={styles.settingInfo}>
        <span className={styles.settingLabel}>{label}</span>
        {description && <p className={styles.settingDesc}>{description}</p>}
      </div>
      <div
        className={
          wide ? styles.settingControlWide : stacked ? styles.settingControlFull : styles.settingControl
        }
      >
        {children}
      </div>
    </div>
  );
}

function buildFormFromTrip(trip: NonNullable<ReturnType<typeof useTripsStore.getState>["trips"][number]>): TripSettingsForm {
  return {
    name: trip.name ?? "",
    description: trip.description ?? "",
    destination: trip.route?.destination ?? "",
    startDate: toDateInputValue(trip.startDate),
    endDate: toDateInputValue(trip.endDate),
    workspaceMode: trip.workspaceMode === "group" ? "group" : "solo",
  };
}

function formsEqual(a: TripSettingsForm, b: TripSettingsForm): boolean {
  return (
    a.name === b.name &&
    a.description === b.description &&
    a.destination === b.destination &&
    a.startDate === b.startDate &&
    a.endDate === b.endDate &&
    a.workspaceMode === b.workspaceMode
  );
}

function tripDateRange(trip: Trip): string | undefined {
  const start = toDateInputValue(trip.startDate);
  const end = toDateInputValue(trip.endDate);
  if (start && end) return `${start} - ${end}`;
  return start || end || undefined;
}

function buildTripRoutePlanExport(trip: Trip, stops: RouteStop[], legs: RouteLeg[], budget?: ExportBudget): TripRoutePlanExport {
  return {
    tripName: trip.name,
    dateRange: tripDateRange(trip),
    stops: stops.map((stop) => ({
      day: stop.day,
      time: stop.time,
      name: stop.name,
      description: stop.description,
      tags: stop.tags?.map((tag) => tag.labelKey).filter(Boolean),
    })),
    legs: legs.map((leg) => ({
      mode: leg.mode,
      duration: leg.duration,
      distance: leg.distance,
      via: leg.via,
    })),
    currency: budget?.currency ?? trip.currency ?? "BYN",
    totalSpent: typeof budget?.total_spent === "number" ? budget.total_spent : undefined,
    participantTotals: budget?.participant_totals,
  };
}

export function TripSettingsView({ tripId }: TripSettingsViewProps) {
  const { t } = useTranslation();
  const pathname = usePathname();
  const locale = getLocaleFromPath(pathname) ?? DEFAULT_LOCALE;
  const { user, isGuest } = useAuthStore();
  const router = useRouter();
  const trip = useTripsStore((s) => s.trips.find((tr) => tr.id === tripId));
  const updateTrip = useTripsStore((s) => s.updateTrip);
  const removeMember = useTripsStore((s) => s.removeMember);
  const deleteTrip = useTripsStore((s) => s.deleteTrip);

  const [activeSection, setActiveSection] = useState<SettingsSection>("general");
  const [form, setForm] = useState<TripSettingsForm | null>(() =>
    trip ? buildFormFromTrip(trip) : null
  );
  const [baseline, setBaseline] = useState<TripSettingsForm | null>(() =>
    trip ? buildFormFromTrip(trip) : null
  );
  const [saving, setSaving] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteAcknowledged, setDeleteAcknowledged] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [shareQrOpen, setShareQrOpen] = useState(false);

  useEffect(() => {
    if (!trip) return;
    const next = buildFormFromTrip(trip);
    setForm((prev) => {
      if (!prev || !baseline || formsEqual(prev, baseline)) {
        setBaseline(next);
        return next;
      }
      return prev;
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only when trip data changes and form is clean
  }, [trip?.id, trip?.updatedAt, trip?.name, trip?.description, trip?.startDate, trip?.endDate, trip?.workspaceMode, trip?.route?.destination]);

  const members = useMemo(() => {
    const list = trip?.members ?? [];
    const withUser = list.map((m) =>
      m.id === user?.id
        ? { ...m, name: user.name ?? m.name, email: user.email ?? m.email, avatar: user.avatar ?? m.avatar }
        : m
    );
    const me = withUser.filter((m) => m.id === user?.id);
    const others = withUser.filter((m) => m.id !== user?.id);
    return [...me, ...others];
  }, [trip?.members, user?.avatar, user?.email, user?.id, user?.name]);

  const pendingInvites = trip?.pendingInvites?.filter((i) => i.status === "pending") ?? [];

  const isOrganizer =
    trip?.ownerId === user?.id || members.find((m) => m.id === user?.id)?.role === "organizer";

  const canDeleteTrip = Boolean(
    trip && (isGuest || !trip.ownerId || trip.ownerId === user?.id)
  );

  const isDirty = form && baseline ? !formsEqual(form, baseline) : false;

  const patchField = useCallback(<K extends keyof TripSettingsForm>(key: K, value: TripSettingsForm[K]) => {
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
  }, []);

  const handleReset = () => {
    if (baseline) setForm(baseline);
  };

  const handleSave = async () => {
    if (!trip || !form || !isOrganizer) return;
    if (form.startDate && form.endDate && form.startDate > form.endDate) {
      showToast.error(t("tripWorkspace.settings.dateError"));
      return;
    }
    const trimmedName = form.name.trim();
    if (!trimmedName) {
      showToast.error(t("tripWorkspace.settings.nameRequired"));
      return;
    }

    if (form.workspaceMode === "solo" && trip.workspaceMode === "group") {
      const otherMembers = members.filter((member) => member.id !== trip.ownerId);
      if (otherMembers.length > 0) {
        showToast.error(t("tripWorkspace.settings.soloModeMembersBlocked"));
        return;
      }
      if (pendingInvites.length > 0 && !window.confirm(t("tripWorkspace.settings.soloModeRevokeWarning"))) {
        return;
      }
    }

    setSaving(true);
    try {
      const destination = form.destination.trim();
      let route: TravelRoute | null = trip.route;
      if (destination) {
        route = trip.route
          ? { ...trip.route, destination }
          : {
              destination,
              points: [],
              totalDuration: "",
              description: form.description.trim(),
            };
      } else if (trip.route) {
        route = { ...trip.route, destination: "" };
      }

      await updateTrip(trip.id, {
        name: trimmedName,
        description: form.description.trim(),
        startDate: form.startDate || undefined,
        endDate: form.endDate || undefined,
        workspaceMode: form.workspaceMode,
        route,
      });

      const saved = { ...form, name: trimmedName, destination, description: form.description.trim() };
      setBaseline(saved);
      setForm(saved);
      showToast.success(t("tripWorkspace.settings.saved"));
    } catch (error) {
      const code = error instanceof ApiError ? error.body?.code : undefined;
      if (code === "TRIP_DATES_ROUTE_CONFLICT") {
        showToast.error(t("tripWorkspace.settings.routeDateConflict"));
      } else if (code === "TRIP_DATES_CALENDAR_CONFLICT") {
        showToast.error(t("tripWorkspace.settings.calendarDateConflict"));
      } else if (code === "TRIP_DATE_INVALID") {
        showToast.error(t("tripWorkspace.settings.dateError"));
      } else {
        showToast.error(t("tripWorkspace.settings.saveError"));
      }
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveMember = async (member: TripMember) => {
    if (!trip || !isOrganizer || member.id === trip.ownerId) return;
    setRemovingId(member.id);
    try {
      await removeMember(trip.id, member.id);
      showToast.success(t("tripWorkspace.group.memberRemoved"));
    } catch {
      showToast.error(t("tripWorkspace.settings.removeError"));
    } finally {
      setRemovingId(null);
    }
  };

  const handleDeleteTrip = async () => {
    if (!trip || !canDeleteTrip || deleting || !deleteAcknowledged) return;
    setDeleting(true);
    try {
      await deleteTrip(trip.id);
      showToast.success(t("trips.deleted"));
      setDeleteOpen(false);
      setDeleteAcknowledged(false);
      router.push(withLocale("/dashboard/trips", locale));
    } catch {
      showToast.error(t("tripWorkspace.settings.deleteTripError"));
    } finally {
      setDeleting(false);
    }
  };

  const groupHref = withLocale(`/dashboard/trip/${tripId}/group`, locale);

  const loadExportPlan = async (): Promise<TripRoutePlanExport | null> => {
    if (!trip) return null;
    const [route, budget] = await Promise.all([
      api.get<{ stops?: RouteStop[]; legs?: RouteLeg[] }>(`/trips/${trip.id}/route`, { retry: true, timeoutMs: 25000 }),
      api.get<ExportBudget>(`/trips/${trip.id}/budget`, { retry: true, timeoutMs: 25000 }),
    ]);
    const stops = Array.isArray(route.stops) ? route.stops : [];
    if (stops.length === 0) return null;
    return buildTripRoutePlanExport(trip, stops, Array.isArray(route.legs) ? route.legs : [], budget);
  };

  const handleExportPdf = async () => {
    if (!trip || exportingPdf) return;
    setExportingPdf(true);
    try {
      const plan = await loadExportPlan();
      if (!plan) {
        showToast.error(t("tripWorkspace.route.exportPdfEmpty"));
        return;
      }
      await exportTripRoutePlanToPDF(plan, undefined, locale);
    } catch {
      showToast.error(t("tripWorkspace.route.exportPdfError"));
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportExcel = async () => {
    if (!trip || exportingExcel) return;
    setExportingExcel(true);
    try {
      const plan = await loadExportPlan();
      if (!plan) {
        showToast.error(t("tripWorkspace.route.exportPdfEmpty"));
        return;
      }
      await exportTripRoutePlanToExcel(plan, locale);
    } catch {
      showToast.error(t("pdf.fileCreateError"));
    } finally {
      setExportingExcel(false);
    }
  };

  const handleCopyReadonlyLink = async () => {
    if (!trip) return;
    await copyShareLink(trip.id);
  };

  const navItems: { key: SettingsSection; icon: typeof ClipboardList; label: string }[] = [
    {
      key: "general",
      icon: ClipboardList,
      label: t("tripWorkspace.settings.basicInfo"),
    },
    {
      key: "participants",
      icon: Users,
      label: t("tripWorkspace.settings.participants"),
    },
  ];

  const sectionLabel =
    activeSection === "general"
      ? t("tripWorkspace.settings.basicInfo")
      : t("tripWorkspace.settings.participants");

  if (!trip || !form) {
    return (
      <div className={styles.root}>
        <div className={styles.loadingWrap}>
          <Loader label={t("common.loading")} />
        </div>
      </div>
    );
  }

  const fieldsDisabled = !isOrganizer || saving;

  return (
    <div className={styles.root} data-trip-id={tripId}>
      <div className={styles.layout}>
        <aside className={styles.sidebar} aria-label={t("tripWorkspace.settings.title")}>
          <div className={styles.mobileTabs} role="tablist">
            {navItems.map(({ key, icon: Icon, label }) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={activeSection === key}
                tabIndex={activeSection === key ? 0 : -1}
                className={activeSection === key ? `${styles.mobileTab} ${styles.mobileTabActive}` : styles.mobileTab}
                onKeyDown={(event) => {
                  if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
                  event.preventDefault();
                  const current = navItems.findIndex((item) => item.key === key);
                  const next = event.key === "Home" ? 0 : event.key === "End" ? navItems.length - 1
                    : (current + (event.key === "ArrowRight" ? 1 : -1) + navItems.length) % navItems.length;
                  setActiveSection(navItems[next].key);
                  const tabs = event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
                  tabs?.[next]?.focus();
                }}
                onClick={() => setActiveSection(key)}
              >
                <Icon size={14} aria-hidden />
                {label}
              </button>
            ))}
          </div>

          <div className={styles.navGroup}>
            <span className={styles.navGroupLabel}>
              {t("tripWorkspace.settings.navTrip")}
            </span>
            {navItems.map(({ key, icon: Icon, label }) => (
              <button
                key={key}
                type="button"
                className={activeSection === key ? `${styles.navItem} ${styles.navItemActive}` : styles.navItem}
                aria-current={activeSection === key ? "page" : undefined}
                onClick={() => setActiveSection(key)}
              >
                <Icon size={16} aria-hidden />
                {label}
              </button>
            ))}
          </div>
        </aside>

        <main className={styles.main}>
          <nav className={styles.breadcrumbs} aria-label={t("common.breadcrumb")}>
            <span>{t("tripWorkspace.nav.settings")}</span>
            <span className={styles.breadcrumbSep} aria-hidden>
              ›
            </span>
            <span>{sectionLabel}</span>
          </nav>

          <div className={styles.contentIntro}>
            <div className={styles.contentHeader}>
              <h1 className={styles.contentTitle}>{sectionLabel}</h1>
              {isOrganizer && activeSection === "general" && (
                <div className={styles.headerActions} data-alesya-target="settings-save">
                  <Button type="button" variant="outline" disabled={!isDirty || saving} onClick={handleReset}>
                    {t("common.cancel")}
                  </Button>
                  <Button type="button" variant="primary" disabled={!isDirty || saving} onClick={() => void handleSave()}>
                    {saving ? t("common.loading") : t("common.save")}
                  </Button>
                </div>
              )}
            </div>
          </div>

          {activeSection === "general" && (
            <section className={styles.section} aria-labelledby="trip-settings-general">
              {!isOrganizer && (
                <p className={styles.readOnlyHint}>
                  {t("tripWorkspace.settings.readOnlyHint")}
                </p>
              )}

              <h2 id="trip-settings-general" className={styles.sectionTitle}>
                {t("tripWorkspace.settings.tripDetails")}
              </h2>
              <div className={styles.sectionDivider} />

              <SettingsRow
                label={t("tripWorkspace.settings.name")}
                description={t("tripWorkspace.settings.nameDesc")}
              >
                <Input
                  className={styles.unlabeledField}
                  value={form.name}
                  onChange={(e) => patchField("name", e.target.value)}
                  disabled={fieldsDisabled}
                  placeholder={t("tripWorkspace.settings.namePlaceholder")}
                  aria-label={t("tripWorkspace.settings.name")}
                />
              </SettingsRow>

              <SettingsRow
                label={t("tripWorkspace.settings.destination")}
                description={t("tripWorkspace.settings.destinationDesc")}
              >
                <Input
                  className={styles.unlabeledField}
                  value={form.destination}
                  onChange={(e) => patchField("destination", e.target.value)}
                  disabled={fieldsDisabled}
                  iconLeft={<MapPin size={15} />}
                  placeholder={t("tripWorkspace.settings.destinationPlaceholder")}
                  aria-label={t("tripWorkspace.settings.destination")}
                />
              </SettingsRow>

              <SettingsRow
                label={t("tripWorkspace.settings.tripMode")}
                description={t("tripWorkspace.settings.tripModeDesc")}
              >
                <Select
                  className={styles.unlabeledField}
                  value={form.workspaceMode}
                  onChange={(e) => patchField("workspaceMode", e.target.value as "solo" | "group")}
                  disabled={fieldsDisabled}
                  aria-label={t("tripWorkspace.settings.tripMode")}
                >
                  <option value="solo">{t("tripWorkspace.settings.modeSolo")}</option>
                  <option value="group">{t("tripWorkspace.settings.modeGroup")}</option>
                </Select>
              </SettingsRow>

              <SettingsRow
                label={t("tripWorkspace.settings.description")}
                description={t("tripWorkspace.settings.descriptionDesc")}
                stacked
                wide
              >
                <Textarea
                  className={styles.unlabeledField}
                  value={form.description}
                  onChange={(e) => patchField("description", e.target.value)}
                  disabled={fieldsDisabled}
                  rows={3}
                  placeholder={t("tripWorkspace.settings.descriptionPlaceholder")}
                  aria-label={t("tripWorkspace.settings.description")}
                />
              </SettingsRow>

              <h2 className={cn(styles.sectionTitle, styles.sectionTitleSpaced)}>
                {t("tripWorkspace.settings.scheduleSection")}
              </h2>
              <div className={styles.sectionDivider} />

              <SettingsRow
                label={t("tripWorkspace.settings.dates")}
                description={t("tripWorkspace.settings.datesDesc")}
                wide
              >
                <div className={styles.datePair}>
                  <Input
                    className={styles.unlabeledField}
                    type="date"
                    value={form.startDate}
                    onChange={(e) => patchField("startDate", e.target.value)}
                    disabled={fieldsDisabled}
                    aria-label={t("tripWorkspace.group.startDate")}
                  />
                  <Input
                    className={styles.unlabeledField}
                    type="date"
                    value={form.endDate}
                    onChange={(e) => patchField("endDate", e.target.value)}
                    disabled={fieldsDisabled}
                    aria-label={t("tripWorkspace.group.endDate")}
                  />
                </div>
              </SettingsRow>



              <h2 className={cn(styles.sectionTitle, styles.sectionTitleSpaced)}>
                {t("tripWorkspace.settings.billingSection")}
              </h2>
              <div className={styles.sectionDivider} />
              <div className={styles.dangerZone}>
                <div className={styles.dangerCopy}>
                  <p className={styles.dangerTitle}>{t("tripWorkspace.settings.billingTitle")}</p>
                  <p className={styles.dangerDesc}>{t("tripWorkspace.settings.billingDesc")}</p>
                </div>
                <Link href={withLocale(`/dashboard/profile/billing?tripId=${encodeURIComponent(tripId)}`, locale)} className={styles.groupLink}>
                  <Crown size={15} aria-hidden />
                  {t("tripWorkspace.settings.billingAction")}
                </Link>
              </div>

              <h2 className={cn(styles.sectionTitle, styles.sectionTitleSpaced)}>
                {t("tripWorkspace.settings.exportSection")}
              </h2>
              <div className={styles.sectionDivider} />
              <div className={styles.dangerZone}>
                <div className={styles.dangerCopy}>
                  <p className={styles.dangerTitle}>{t("tripWorkspace.route.exportPdf")}</p>
                  <p className={styles.dangerDesc}>{t("tripWorkspace.settings.exportPdfDesc")}</p>
                </div>
                <Button type="button" variant="outline" disabled={exportingPdf} onClick={() => void handleExportPdf()}>
                  <Download size={15} aria-hidden />
                  {exportingPdf ? t("common.loading") : t("tripWorkspace.route.exportPdf")}
                </Button>
              </div>
              <div className={styles.dangerZone}>
                <div className={styles.dangerCopy}>
                  <p className={styles.dangerTitle}>{t("tripWorkspace.settings.exportExcelTitle")}</p>
                  <p className={styles.dangerDesc}>{t("tripWorkspace.settings.exportExcelDesc")}</p>
                </div>
                <Button type="button" variant="outline" disabled={exportingExcel} onClick={() => void handleExportExcel()}>
                  <FileSpreadsheet size={15} aria-hidden />
                  {exportingExcel ? t("common.loading") : t("tripWorkspace.settings.exportExcelAction")}
                </Button>
              </div>
              <div className={styles.dangerZone}>
                <div className={styles.dangerCopy}>
                  <p className={styles.dangerTitle}>{t("tripWorkspace.settings.shareRouteTitle")}</p>
                  <p className={styles.dangerDesc}>{t("tripWorkspace.settings.shareRouteDesc")}</p>
                </div>
                <div className={styles.exportActions}>
                  <Button type="button" variant="outline" onClick={() => void handleCopyReadonlyLink()}>
                    <Link2 size={15} aria-hidden />
                    {t("tripWorkspace.settings.copyRouteLink")}
                  </Button>
                  <Button type="button" variant="outline" onClick={() => setShareQrOpen(true)}>
                    <QrCode size={15} aria-hidden />
                    {t("tripWorkspace.settings.routeQr")}
                  </Button>
                </div>
              </div>

              <QRModal
                isOpen={shareQrOpen}
                onClose={() => setShareQrOpen(false)}
                tripId={trip.id}
                tripName={trip.name}
                mode="view"
              />

              {canDeleteTrip && (
                <>
                  <h2 className={cn(styles.sectionTitle, styles.sectionTitleSpaced)}>
                    {t("tripWorkspace.settings.dangerZone")}
                  </h2>
                  <div className={styles.sectionDivider} />
                  <div className={styles.dangerZone}>
                    <div className={styles.dangerCopy}>
                      <p className={styles.dangerTitle}>
                        {t("tripWorkspace.settings.deleteTripTitle")}
                      </p>
                      <p className={styles.dangerDesc}>
                        {t(
                          "tripWorkspace.settings.deleteTripDesc"
                        )}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      className={styles.dangerBtn}
                      onClick={() => { setDeleteAcknowledged(false); setDeleteOpen(true); }}
                    >
                      <Trash2 size={15} aria-hidden />
                      {t("tripWorkspace.settings.deleteTripAction")}
                    </Button>
                  </div>
                </>
              )}
            </section>
          )}

          {activeSection === "participants" && (
            <section className={styles.section} aria-labelledby="trip-settings-participants">
              <div className={styles.contentHeader} style={{ marginBottom: 0 }}>
                <h2 id="trip-settings-participants" className={styles.sectionTitle} style={{ margin: 0 }}>
                  {t("tripWorkspace.settings.participants")}
                </h2>
                <Link href={groupHref} className={styles.groupLink}>
                  {t("tripWorkspace.settings.openGroup")}
                  <ArrowUpRight size={14} />
                </Link>
              </div>
              <div className={styles.sectionDivider} />

              {members.length === 0 ? (
                <p className={styles.emptyHint}>
                  {t("tripWorkspace.settings.noMembers")}
                </p>
              ) : (
                <ul className={styles.membersList} data-alesya-target="settings-members">
                  {members.map((member) => (
                    <li key={member.id} className={styles.memberRow}>
                      <Avatar src={member.avatar} name={member.name} size="sm" />
                      <div className={styles.memberInfo}>
                        <div className={styles.memberNameRow}>
                          <span className={styles.memberName}>{member.name}</span>
                          {member.role === "organizer" && (
                            <Badge tone="brand" size="sm">
                              <Crown size={10} style={{ marginRight: 4, verticalAlign: -1 }} />
                              {t("tripWorkspace.participants.organizer")}
                            </Badge>
                          )}
                        </div>
                        <span className={styles.memberMeta}>
                          {member.email}
                          {member.status ? ` · ${memberStatusLabel(member.status, t)}` : ""}
                        </span>
                      </div>
                      {isOrganizer && member.id !== trip.ownerId && member.id !== user?.id && (
                        <div className={styles.memberActions}>
                          <button
                            type="button"
                            className={styles.iconBtn}
                            aria-label={t("tripWorkspace.group.removeMember")}
                            disabled={removingId === member.id}
                            onClick={() => void handleRemoveMember(member)}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}

              {pendingInvites.length > 0 && (
                <>
                  <h3 className={styles.subsectionTitle}>
                    {t("tripWorkspace.settings.pendingInvites")}
                  </h3>
                  <ul className={styles.pendingList}>
                    {pendingInvites.map((invite) => (
                      <li key={invite.id} className={styles.pendingRow}>
                        <span>{invite.email ?? t("tripWorkspace.group.inviteLink")}</span>
                        <Badge tone="neutral" size="sm">
                          {t("tripWorkspace.group.statsPending")}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                </>
              )}

              <h3 className={styles.subsectionTitle}>
                {t("tripWorkspace.group.inviteTitle")}
              </h3>
              <TripInviteControls tripId={tripId} variant="inline" />

              <Link href={groupHref} className={styles.groupLink}>
                <Settings2 size={14} />
                {t("tripWorkspace.settings.manageGroup")}
                <ArrowUpRight size={14} />
              </Link>
            </section>
          )}
        </main>
      </div>

      <Modal
        open={deleteOpen}
        onClose={() => { if (!deleting) { setDeleteOpen(false); setDeleteAcknowledged(false); } }}
        title={t("tripWorkspace.settings.deleteTripConfirmTitle")}
        subtitle={t(
          "tripWorkspace.settings.deleteTripConfirmMessage", { name: trip.name }
        )}
        size="sm"
        footer={
          <div className={styles.modalFooter}>
            <Button type="button" variant="outline" disabled={deleting} onClick={() => { setDeleteOpen(false); setDeleteAcknowledged(false); }}>
              {t("common.cancel")}
            </Button>
            <Button type="button" variant="danger" disabled={deleting || !deleteAcknowledged} onClick={() => void handleDeleteTrip()}>
              {deleting
                ? t("common.loading")
                : t("tripWorkspace.settings.deleteTripConfirm")}
            </Button>
          </div>
        }
      >
        <div className={styles.deleteConfirmBody}>
          <span className={styles.dangerDesc}>
            {t("tripWorkspace.settings.deleteTripDesc")}
          </span>
          <label className={styles.deleteAcknowledge}>
            <input
              type="checkbox"
              checked={deleteAcknowledged}
              onChange={(event) => setDeleteAcknowledged(event.target.checked)}
            />
            <span>{t("personal.trips.deleteAcknowledge")}</span>
          </label>
        </div>
      </Modal>
    </div>
  );
}
