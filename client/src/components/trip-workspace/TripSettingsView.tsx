"use client";

import { ArrowUpRight, ClipboardList, Crown, Download, MapPin, Settings2, Trash2, Users } from "lucide-react";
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
import type { TravelRoute } from "@/lib/groq";
import { api } from "@/lib/apiClient";
import { useAuthStore } from "@/store/authStore";
import { useTripsStore, type Trip, type TripMember } from "@/store/tripsStore";
import { TripInviteControls } from "./TripInviteControls";
import { memberStatusLabel } from "./tripGroupMemberUtils";
import { exportRouteToPDF, exportTripRoutePlanToPDF, type TripRoutePlanExport } from "@/lib/pdfExport";
import type { RouteLeg, RouteStop } from "@/types/tripRoute";
import styles from "./TripSettingsView.module.scss";

interface TripSettingsViewProps {
  tripId: string;
}

type SettingsSection = "general" | "participants";

interface TripSettingsForm {
  name: string;
  description: string;
  destination: string;
  startDate: string;
  endDate: string;
  note: string;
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
    note: trip.note ?? "",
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
    a.note === b.note &&
    a.workspaceMode === b.workspaceMode
  );
}

function tripDateRange(trip: Trip): string | undefined {
  const start = toDateInputValue(trip.startDate);
  const end = toDateInputValue(trip.endDate);
  if (start && end) return `${start} - ${end}`;
  return start || end || undefined;
}

function buildTripRoutePlanExport(trip: Trip, stops: RouteStop[], legs: RouteLeg[]): TripRoutePlanExport {
  return {
    tripName: trip.name,
    dateRange: tripDateRange(trip),
    stops: stops.map((stop) => ({
      day: stop.day,
      time: stop.time,
      name: stop.name,
      description: stop.description,
      tags: stop.tags?.map((tag) => tag.fallback || tag.labelKey).filter(Boolean),
    })),
    legs: legs.map((leg) => ({
      mode: leg.mode,
      duration: leg.duration,
      distance: leg.distance,
      via: leg.via,
    })),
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
  const [deleting, setDeleting] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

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
  }, [trip?.id, trip?.updatedAt, trip?.name, trip?.description, trip?.note, trip?.startDate, trip?.endDate, trip?.workspaceMode, trip?.route?.destination]);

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
      showToast.error(t("tripWorkspace.settings.dateError", "Дата начала не может быть позже даты окончания"));
      return;
    }
    const trimmedName = form.name.trim();
    if (!trimmedName) {
      showToast.error(t("tripWorkspace.settings.nameRequired", "Укажите название поездки"));
      return;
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
        note: form.note.trim(),
        startDate: form.startDate || undefined,
        endDate: form.endDate || undefined,
        workspaceMode: form.workspaceMode,
        route,
      });

      const saved = { ...form, name: trimmedName, destination, description: form.description.trim(), note: form.note.trim() };
      setBaseline(saved);
      setForm(saved);
      showToast.success(t("tripWorkspace.settings.saved", "Настройки сохранены"));
    } catch {
      showToast.error(t("tripWorkspace.settings.saveError", "Не удалось сохранить настройки"));
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveMember = async (member: TripMember) => {
    if (!trip || !isOrganizer || member.id === trip.ownerId) return;
    setRemovingId(member.id);
    try {
      await removeMember(trip.id, member.id);
      showToast.success(t("tripWorkspace.group.memberRemoved", "Участник удалён"));
    } catch {
      showToast.error(t("tripWorkspace.settings.removeError", "Не удалось удалить участника"));
    } finally {
      setRemovingId(null);
    }
  };

  const handleDeleteTrip = async () => {
    if (!trip || !canDeleteTrip || deleting) return;
    setDeleting(true);
    try {
      await deleteTrip(trip.id);
      showToast.success(t("trips.deleted", "Поездка удалена"));
      setDeleteOpen(false);
      router.push(withLocale("/dashboard/trips", locale));
    } catch {
      showToast.error(t("tripWorkspace.settings.deleteTripError", "Не удалось удалить поездку"));
    } finally {
      setDeleting(false);
    }
  };

  const groupHref = withLocale(`/dashboard/trip/${tripId}/group`, locale);

  const handleExportPdf = async () => {
    if (!trip || exportingPdf) return;
    setExportingPdf(true);
    try {
      if (trip.route?.points?.length) {
        await exportRouteToPDF(trip.route, undefined, locale);
        return;
      }

      const route = await api.get<{ stops?: RouteStop[]; legs?: RouteLeg[] }>(`/trips/${trip.id}/route`, {
        retry: true,
        timeoutMs: 25000,
      });
      const stops = Array.isArray(route.stops) ? route.stops : [];
      if (stops.length === 0) {
        showToast.error(t("tripWorkspace.route.exportPdfEmpty", "Маршрут пока пустой"));
        return;
      }
      await exportTripRoutePlanToPDF(
        buildTripRoutePlanExport(trip, stops, Array.isArray(route.legs) ? route.legs : []),
        undefined,
        locale
      );
    } catch {
      showToast.error(t("tripWorkspace.route.exportPdfError", "Не удалось экспортировать PDF"));
    } finally {
      setExportingPdf(false);
    }
  };

  const navItems: { key: SettingsSection; icon: typeof ClipboardList; label: string }[] = [
    {
      key: "general",
      icon: ClipboardList,
      label: t("tripWorkspace.settings.basicInfo", "Основное"),
    },
    {
      key: "participants",
      icon: Users,
      label: t("tripWorkspace.settings.participants", "Участники"),
    },
  ];

  const sectionLabel =
    activeSection === "general"
      ? t("tripWorkspace.settings.basicInfo", "Основное")
      : t("tripWorkspace.settings.participants", "Участники");

  if (!trip || !form) {
    return (
      <div className={styles.root}>
        <div className={styles.loadingWrap}>
          <Loader label={t("common.loading", "Загрузка…")} />
        </div>
      </div>
    );
  }

  const fieldsDisabled = !isOrganizer || saving;

  return (
    <div className={styles.root} data-trip-id={tripId}>
      <div className={styles.layout}>
        <aside className={styles.sidebar} aria-label={t("tripWorkspace.settings.title", "Настройки поездки")}>
          <div className={styles.mobileTabs} role="tablist">
            {navItems.map(({ key, icon: Icon, label }) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={activeSection === key}
                className={activeSection === key ? `${styles.mobileTab} ${styles.mobileTabActive}` : styles.mobileTab}
                onClick={() => setActiveSection(key)}
              >
                <Icon size={14} aria-hidden />
                {label}
              </button>
            ))}
          </div>

          <div className={styles.navGroup}>
            <span className={styles.navGroupLabel}>
              {t("tripWorkspace.settings.navTrip", "ПОЕЗДКА")}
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
          <nav className={styles.breadcrumbs} aria-label={t("common.breadcrumb", "Breadcrumb")}>
            <span>{t("tripWorkspace.nav.settings", "Настройки")}</span>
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
                    {t("common.cancel", "Отмена")}
                  </Button>
                  <Button type="button" variant="primary" disabled={!isDirty || saving} onClick={() => void handleSave()}>
                    {saving ? t("common.loading", "Загрузка…") : t("common.save", "Сохранить")}
                  </Button>
                </div>
              )}
            </div>
          </div>

          {activeSection === "general" && (
            <section className={styles.section} aria-labelledby="trip-settings-general">
              {!isOrganizer && (
                <p className={styles.readOnlyHint}>
                  {t("tripWorkspace.settings.readOnlyHint", "Редактировать может только организатор поездки.")}
                </p>
              )}

              <h2 id="trip-settings-general" className={styles.sectionTitle}>
                {t("tripWorkspace.settings.tripDetails", "Trip details")}
              </h2>
              <div className={styles.sectionDivider} />

              <SettingsRow
                label={t("tripWorkspace.settings.name", "Название")}
                description={t("tripWorkspace.settings.nameDesc", "How this trip appears in your workspace.")}
              >
                <Input
                  className={styles.unlabeledField}
                  value={form.name}
                  onChange={(e) => patchField("name", e.target.value)}
                  disabled={fieldsDisabled}
                  placeholder={t("tripWorkspace.settings.namePlaceholder", "Например, выходные в Бресте")}
                  aria-label={t("tripWorkspace.settings.name", "Название")}
                />
              </SettingsRow>

              <SettingsRow
                label={t("tripWorkspace.settings.destination", "Направление")}
                description={t("tripWorkspace.settings.destinationDesc", "Primary route or destination.")}
              >
                <Input
                  className={styles.unlabeledField}
                  value={form.destination}
                  onChange={(e) => patchField("destination", e.target.value)}
                  disabled={fieldsDisabled}
                  iconLeft={<MapPin size={15} />}
                  placeholder={t("tripWorkspace.settings.destinationPlaceholder", "Минск → Брест")}
                  aria-label={t("tripWorkspace.settings.destination", "Направление")}
                />
              </SettingsRow>

              <SettingsRow
                label={t("tripWorkspace.settings.tripMode", "Формат поездки")}
                description={t("tripWorkspace.settings.tripModeDesc", "Solo planning or shared group workspace.")}
              >
                <Select
                  className={styles.unlabeledField}
                  value={form.workspaceMode}
                  onChange={(e) => patchField("workspaceMode", e.target.value as "solo" | "group")}
                  disabled={fieldsDisabled}
                  aria-label={t("tripWorkspace.settings.tripMode", "Формат поездки")}
                >
                  <option value="solo">{t("tripWorkspace.settings.modeSolo", "Соло")}</option>
                  <option value="group">{t("tripWorkspace.settings.modeGroup", "Группа")}</option>
                </Select>
              </SettingsRow>

              <SettingsRow
                label={t("tripWorkspace.settings.description", "Описание")}
                description={t("tripWorkspace.settings.descriptionDesc", "Brief summary of plans and goals.")}
                stacked
                wide
              >
                <Textarea
                  className={styles.unlabeledField}
                  value={form.description}
                  onChange={(e) => patchField("description", e.target.value)}
                  disabled={fieldsDisabled}
                  rows={3}
                  placeholder={t("tripWorkspace.settings.descriptionPlaceholder", "Кратко о планах и целях поездки")}
                  aria-label={t("tripWorkspace.settings.description", "Описание")}
                />
              </SettingsRow>

              <h2 className={cn(styles.sectionTitle, styles.sectionTitleSpaced)}>
                {t("tripWorkspace.settings.scheduleSection", "Schedule")}
              </h2>
              <div className={styles.sectionDivider} />

              <SettingsRow
                label={t("tripWorkspace.settings.dates", "Trip dates")}
                description={t("tripWorkspace.settings.datesDesc", "Start and end of the trip.")}
                wide
              >
                <div className={styles.datePair}>
                  <Input
                    className={styles.unlabeledField}
                    type="date"
                    value={form.startDate}
                    onChange={(e) => patchField("startDate", e.target.value)}
                    disabled={fieldsDisabled}
                    aria-label={t("tripWorkspace.group.startDate", "Начало")}
                  />
                  <Input
                    className={styles.unlabeledField}
                    type="date"
                    value={form.endDate}
                    onChange={(e) => patchField("endDate", e.target.value)}
                    disabled={fieldsDisabled}
                    aria-label={t("tripWorkspace.group.endDate", "Конец")}
                  />
                </div>
              </SettingsRow>

              <SettingsRow
                label={t("tripWorkspace.settings.organizerNote", "Заметка организатора")}
                description={t("tripWorkspace.settings.noteDesc", "Visible to all trip participants.")}
                stacked
                wide
              >
                <Textarea
                  className={styles.unlabeledField}
                  value={form.note}
                  onChange={(e) => patchField("note", e.target.value)}
                  disabled={fieldsDisabled}
                  rows={3}
                  placeholder={t("tripWorkspace.group.notePlaceholder", "Напишите важное для участников…")}
                  aria-label={t("tripWorkspace.settings.organizerNote", "Заметка организатора")}
                />
              </SettingsRow>

              <h2 className={cn(styles.sectionTitle, styles.sectionTitleSpaced)}>
                {t("tripWorkspace.settings.exportSection", "Экспорт")}
              </h2>
              <div className={styles.sectionDivider} />
              <div className={styles.dangerZone}>
                <div className={styles.dangerCopy}>
                  <p className={styles.dangerTitle}>
                    {t("tripWorkspace.route.exportPdf", "PDF")}
                  </p>
                  <p className={styles.dangerDesc}>
                    {t("tripWorkspace.settings.exportPdfDesc", "Скачать маршрут-план в формате PDF.")}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  disabled={exportingPdf}
                  onClick={() => void handleExportPdf()}
                >
                  <Download size={15} aria-hidden />
                  {exportingPdf ? t("common.loading", "Загрузка…") : t("tripWorkspace.route.exportPdf", "PDF")}
                </Button>
              </div>

              {canDeleteTrip && (
                <>
                  <h2 className={cn(styles.sectionTitle, styles.sectionTitleSpaced)}>
                    {t("tripWorkspace.settings.dangerZone", "Опасная зона")}
                  </h2>
                  <div className={styles.sectionDivider} />
                  <div className={styles.dangerZone}>
                    <div className={styles.dangerCopy}>
                      <p className={styles.dangerTitle}>
                        {t("tripWorkspace.settings.deleteTripTitle", "Удалить поездку")}
                      </p>
                      <p className={styles.dangerDesc}>
                        {t(
                          "tripWorkspace.settings.deleteTripDesc",
                          "Маршрут, бронирования, бюджет и все данные поездки будут удалены без возможности восстановления."
                        )}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      className={styles.dangerBtn}
                      onClick={() => setDeleteOpen(true)}
                    >
                      <Trash2 size={15} aria-hidden />
                      {t("tripWorkspace.settings.deleteTripAction", "Удалить поездку")}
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
                  {t("tripWorkspace.settings.participants", "Участники")}
                </h2>
                <Link href={groupHref} className={styles.groupLink}>
                  {t("tripWorkspace.settings.openGroup", "Подробнее в группе")}
                  <ArrowUpRight size={14} />
                </Link>
              </div>
              <div className={styles.sectionDivider} />

              {members.length === 0 ? (
                <p className={styles.emptyHint}>
                  {t("tripWorkspace.settings.noMembers", "Пока нет участников — пригласите друзей.")}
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
                              {t("tripWorkspace.participants.organizer", "Организатор")}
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
                            aria-label={t("tripWorkspace.group.removeMember", "Удалить участника")}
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
                    {t("tripWorkspace.settings.pendingInvites", "Ожидают приглашения")}
                  </h3>
                  <ul className={styles.pendingList}>
                    {pendingInvites.map((invite) => (
                      <li key={invite.email} className={styles.pendingRow}>
                        <span>{invite.email}</span>
                        <Badge tone="neutral" size="sm">
                          {t("tripWorkspace.group.statsPending", "Ожидают ответа")}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                </>
              )}

              <h3 className={styles.subsectionTitle}>
                {t("tripWorkspace.group.inviteTitle", "Пригласить в поездку")}
              </h3>
              <TripInviteControls tripId={tripId} variant="inline" />

              <Link href={groupHref} className={styles.groupLink}>
                <Settings2 size={14} />
                {t("tripWorkspace.settings.manageGroup", "Управление группой и статусами")}
                <ArrowUpRight size={14} />
              </Link>
            </section>
          )}
        </main>
      </div>

      <Modal
        open={deleteOpen}
        onClose={() => !deleting && setDeleteOpen(false)}
        title={t("tripWorkspace.settings.deleteTripConfirmTitle", "Удалить поездку?")}
        subtitle={t(
          "tripWorkspace.settings.deleteTripConfirmMessage",
          "«{{name}}» и все связанные данные будут удалены навсегда.",
          { name: trip.name }
        )}
        size="sm"
        footer={
          <div className={styles.modalFooter}>
            <Button type="button" variant="outline" disabled={deleting} onClick={() => setDeleteOpen(false)}>
              {t("common.cancel", "Отмена")}
            </Button>
            <Button type="button" variant="danger" disabled={deleting} onClick={() => void handleDeleteTrip()}>
              {deleting
                ? t("common.loading", "Загрузка…")
                : t("tripWorkspace.settings.deleteTripConfirm", "Удалить навсегда")}
            </Button>
          </div>
        }
      >
        <span className={styles.dangerDesc}>
          {t("tripWorkspace.settings.deleteTripDesc", "Маршрут, бронирования, бюджет и все данные поездки будут удалены без возможности восстановления.")}
        </span>
      </Modal>
    </div>
  );
}
