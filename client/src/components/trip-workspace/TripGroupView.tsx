"use client";

import {
  Calendar,
  Copy,
  Crown,
  Edit2,
  Link2,
  Mail,
  MapPin,
  Plus,
  QrCode,
  RefreshCw,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslation } from "react-i18next";
import { QRModal } from "@/components/QRModal";
import { Avatar, Badge, Button, Input, Modal, ProgressBar } from "@/components/ui";
import { TripGroupSkeleton } from "@/components/trip-workspace/TripPageSkeletons";
import modalStyles from "@/components/ui/Modal.module.scss";
import { formatDisplayDate, toDateInputValue } from "@/lib/dateUtils";
import { buildTripJoinLink } from "@/lib/tripInviteLink";
import { showToast } from "@/lib/toast";
import { DEFAULT_LOCALE, getLocaleFromPath, withLocale } from "@/i18n/locales";
import { useAuthGate } from "@/hooks/useAuthGate";
import { useAuthStore } from "@/store/authStore";
import {
  useTripsStore,
  type TripMember,
} from "@/store/tripsStore";
import { TripMemberProfileModal } from "./TripMemberProfileModal";
import {
  memberStatusLabel,
  readinessScore,
  statusTone,
} from "./tripGroupMemberUtils";
import styles from "./TripGroupView.module.scss";

interface TripGroupContentProps {
  tripId: string;
}

export function TripGroupContent({ tripId }: TripGroupContentProps) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const pathname = usePathname();
  const locale = getLocaleFromPath(pathname) ?? DEFAULT_LOCALE;
  const { user, isGuest } = useAuthStore();
  const trip = useTripsStore((s) => s.trips.find((tr) => tr.id === tripId));
  const sendInvites = useTripsStore((s) => s.sendInvites);
  const addPendingInvite = useTripsStore((s) => s.addPendingInvite);
  const removePendingInvite = useTripsStore((s) => s.removePendingInvite);
  const removeMember = useTripsStore((s) => s.removeMember);
  const updateTrip = useTripsStore((s) => s.updateTrip);
  const { ensureAuth, gate } = useAuthGate(
    t("authGate.descGroup", "Создание групп и приглашение участников доступны только в аккаунте.")
  );

  const membersRef = useRef<HTMLElement>(null);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [emailInput, setEmailInput] = useState("");
  const [inviteEmails, setInviteEmails] = useState<string[]>([]);
  const [sending, setSending] = useState(false);

  const [selectedMember, setSelectedMember] = useState<TripMember | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<{ id: string; name: string } | null>(null);
  const [readinessOpen, setReadinessOpen] = useState(false);
  const [pendingOpen, setPendingOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [editDatesOpen, setEditDatesOpen] = useState(false);
  const [draftStartDate, setDraftStartDate] = useState("");
  const [draftEndDate, setDraftEndDate] = useState("");
  const [saving, setSaving] = useState(false);

  const isSolo = trip?.workspaceMode === "solo" || (trip?.members?.length ?? 0) === 0;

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

  const avgReadiness = members.length
    ? Math.round(members.reduce((sum, m) => sum + readinessScore(m.status), 0) / members.length)
    : 0;

  const isOrganizer =
    trip?.ownerId === user?.id || members.find((m) => m.id === user?.id)?.role === "organizer";

  const dateRange =
    trip?.startDate && trip?.endDate
      ? `${formatDisplayDate(trip.startDate, i18n.language)} – ${formatDisplayDate(trip.endDate, i18n.language)}`
      : trip?.startDate
        ? formatDisplayDate(trip.startDate, i18n.language)
        : null;

  const chatHref = withLocale(`/dashboard/trip/${tripId}`, locale);

  const statusLabel = (status: TripMember["status"] | undefined) => memberStatusLabel(status, t);

  const scrollToMembers = () => {
    membersRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const openMemberModal = (member: TripMember) => {
    setSelectedMember(member);
  };

  const closeMemberModal = () => {
    setSelectedMember(null);
  };

  const openChatWithMember = () => {
    closeMemberModal();
    router.push(chatHref);
  };

  const addEmail = (): boolean => {
    const email = emailInput.trim().toLowerCase();
    if (!email || !email.includes("@")) {
      showToast.error(t("tripWorkspace.group.invalidEmail", "Введите корректный email"));
      return false;
    }
    if (inviteEmails.includes(email)) return false;
    if (members.some((m) => m.email.toLowerCase() === email)) {
      showToast.error(t("tripWorkspace.group.alreadyMember", "Этот пользователь уже в группе"));
      return false;
    }
    setInviteEmails((prev) => [...prev, email]);
    setEmailInput("");
    return true;
  };

  const buildInviteBatch = (): string[] | null => {
    const batch = [...inviteEmails];
    const pending = emailInput.trim().toLowerCase();
    if (pending && !batch.includes(pending)) {
      batch.push(pending);
    }
    if (batch.length === 0) return null;

    for (const email of batch) {
      if (!email.includes("@")) {
        showToast.error(t("tripWorkspace.group.invalidEmail", "Введите корректный email"));
        return null;
      }
      if (members.some((m) => m.email.toLowerCase() === email)) {
        showToast.error(t("tripWorkspace.group.alreadyMember", "Этот пользователь уже в группе"));
        return null;
      }
    }

    return batch;
  };

  const pendingEmail = emailInput.trim().toLowerCase();
  const canSendInvites =
    inviteEmails.length > 0 || (pendingEmail.length > 0 && pendingEmail.includes("@"));

  const handleSendInvites = async () => {
    if (!ensureAuth() || !trip) return;
    const batch = buildInviteBatch();
    if (!batch) return;

    setSending(true);
    const count = batch.length;
    try {
      if (isGuest) {
        const sentAt = new Date().toISOString().split("T")[0];
        batch.forEach((email) => {
          addPendingInvite(trip.id, { email, status: "pending", sentAt });
        });
      } else {
        await sendInvites(trip.id, batch);
      }
      if (isSolo) {
        await updateTrip(trip.id, { workspaceMode: "group" });
      }
      setInviteEmails([]);
      setEmailInput("");
      setInviteOpen(false);
      showToast.success(
        t("tripWorkspace.group.invitesSent", "Приглашения отправлены ({{count}})", { count })
      );
    } catch {
      showToast.error(t("tripWorkspace.group.inviteError", "Не удалось отправить приглашения"));
    } finally {
      setSending(false);
    }
  };

  const handleCopyLink = () => {
    if (!ensureAuth() || !trip) return;
    const link = buildTripJoinLink(trip.id);
    void navigator.clipboard?.writeText(link).then(() => {
      showToast.success(t("tripWorkspace.group.linkCopied", "Ссылка скопирована"));
    }).catch(() => {
      showToast.error(t("tripWorkspace.group.linkCopyError", "Не удалось скопировать ссылку"));
    });
  };

  const handleRemoveMember = async (memberId: string) => {
    if (!ensureAuth() || !trip) return;
    await removeMember(trip.id, memberId);
    setConfirmRemove(null);
    closeMemberModal();
    showToast.success(t("tripWorkspace.group.memberRemoved", "Участник удалён"));
  };

  const handleCancelInvite = (email: string) => {
    if (!ensureAuth() || !trip) return;
    removePendingInvite(trip.id, email);
    showToast.success(t("tripWorkspace.group.inviteCancelled", "Приглашение отозвано"));
  };

  const handleResendInvite = (email: string) => {
    if (!ensureAuth()) return;
    showToast.success(
      t("tripWorkspace.group.inviteResent", "Приглашение повторно отправлено на {{email}}", { email })
    );
  };

  const openEditDates = () => {
    setDraftStartDate(toDateInputValue(trip?.startDate));
    setDraftEndDate(toDateInputValue(trip?.endDate));
    setEditDatesOpen(true);
  };

  const handleSaveDates = async () => {
    if (!trip) return;
    if (draftStartDate && draftEndDate && draftStartDate > draftEndDate) {
      showToast.error(t("tripWorkspace.group.dateError", "Дата начала не может быть позже даты окончания"));
      return;
    }
    setSaving(true);
    try {
      await updateTrip(trip.id, {
        startDate: draftStartDate || undefined,
        endDate: draftEndDate || undefined,
      });
      setEditDatesOpen(false);
      showToast.success(t("tripWorkspace.group.datesSaved", "Даты обновлены"));
    } finally {
      setSaving(false);
    }
  };

  const subtitleText = isSolo
    ? t("tripWorkspace.group.soloSubtitle", "Пригласите друзей и планируйте вместе.")
    : t("tripWorkspace.group.subtitle", "Участники, статусы и приглашения в одном месте.");

  const datesControl = (
    <>
      {dateRange && (
        <button
          type="button"
          className={styles.datesBtn}
          onClick={() => isOrganizer ? ensureAuth(openEditDates) : showToast.info(t("tripWorkspace.group.datesViewOnly", "Даты может менять только организатор"))}
        >
          <Calendar size={14} aria-hidden />
          {dateRange}
          {isOrganizer && <Edit2 size={12} aria-hidden />}
        </button>
      )}
      {!dateRange && isOrganizer && (
        <button type="button" className={styles.datesBtn} onClick={() => ensureAuth(openEditDates)}>
          <Calendar size={14} aria-hidden />
          {t("tripWorkspace.group.addDates", "Указать даты поездки")}
        </button>
      )}
    </>
  );

  const inviteButton = (
    <Button
      size="sm"
      variant="primary"
      leftIcon={<UserPlus size={16} />}
      data-alesya-target="group-invite"
      onClick={() => ensureAuth(() => setInviteOpen(true))}
    >
      {t("tripWorkspace.group.invite", "Пригласить")}
    </Button>
  );

  if (!trip) {
    return <TripGroupSkeleton />;
  }

  return (
    <div className={styles.root} data-trip-id={tripId}>
      <header className={styles.header}>
        <div className={styles.headerText}>
          <h1 className={styles.title}>{t("tripWorkspace.group.title", "Группа поездки")}</h1>
          <p className={styles.subtitle}>{subtitleText}</p>
          {datesControl}
        </div>
        {inviteButton}
      </header>

      <div className={styles.stats}>
        <button type="button" className={styles.statCard} onClick={scrollToMembers}>
          <span className={styles.statLabel}>{t("tripWorkspace.group.statsMembers", "Участники")}</span>
          <strong className={styles.statValue}>{members.length}</strong>
        </button>
        <button type="button" className={styles.statCard} onClick={() => setReadinessOpen(true)}>
          <span className={styles.statLabel}>{t("tripWorkspace.participants.readiness", "Готовность группы")}</span>
          <strong className={styles.statValue}>{avgReadiness}%</strong>
          <ProgressBar value={avgReadiness} size="sm" className={styles.statBar} />
        </button>
        <button
          type="button"
          className={styles.statCard}
          onClick={() => (pendingInvites.length > 0 ? setPendingOpen(true) : ensureAuth(() => setInviteOpen(true)))}
        >
          <span className={styles.statLabel}>{t("tripWorkspace.group.statsPending", "Ожидают ответа")}</span>
          <strong className={styles.statValue}>{pendingInvites.length}</strong>
        </button>
      </div>

      <div className={styles.sectionHead}>
        <h2>{t("tripWorkspace.group.membersTitle", "Участники")}</h2>
      </div>

      <div className={styles.layout}>
        <section className={styles.main} ref={membersRef} id="trip-group-members" data-alesya-target="group-members">
          {isSolo ? (
            <div className={styles.soloCard}>
              <div className={styles.soloIcon}>
                <Users size={24} aria-hidden />
              </div>
              <h3>{t("tripWorkspace.group.soloTitle", "Пока только вы")}</h3>
              <p>{t("tripWorkspace.group.soloHint", "Отправьте ссылку или email-приглашение, чтобы собрать группу.")}</p>
              <div className={styles.soloActions}>
                <Button variant="primary" leftIcon={<Plus size={16} />} onClick={() => ensureAuth(() => setInviteOpen(true))}>
                  {t("tripWorkspace.inviteFriends", "Пригласить друзей")}
                </Button>
                <Button variant="outline" leftIcon={<Copy size={14} />} onClick={handleCopyLink}>
                  {t("tripWorkspace.group.copyLink", "Скопировать ссылку")}
                </Button>
              </div>
            </div>
          ) : (
            <div className={styles.memberGrid}>
              {members.map((member) => (
                <button
                  key={member.id}
                  type="button"
                  className={styles.memberCard}
                  onClick={() => openMemberModal(member)}
                >
                  <div className={styles.memberTop}>
                    <Avatar src={member.avatar} name={member.name} size="lg" />
                    <div className={styles.memberInfo}>
                      <div className={styles.memberNameRow}>
                        <h3>{member.name}</h3>
                        {member.role === "organizer" && (
                          <span className={styles.organizerBadge}>
                            <Crown size={12} aria-hidden />
                            {t("tripWorkspace.participants.organizer", "Организатор")}
                          </span>
                        )}
                      </div>
                      {member.email && (
                        <p className={styles.memberEmail}>
                          <Mail size={12} aria-hidden />
                          {member.email}
                        </p>
                      )}
                      {member.location && (
                        <p className={styles.memberLocation}>
                          <MapPin size={12} aria-hidden />
                          {member.location}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className={styles.memberFooter}>
                    <Badge tone={statusTone(member.status)} size="sm">
                      {statusLabel(member.status)}
                    </Badge>
                    {isOrganizer && member.role !== "organizer" && member.id !== user?.id && (
                      <span
                        role="button"
                        tabIndex={0}
                        className={styles.removeBtn}
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmRemove({ id: member.id, name: member.name });
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            e.stopPropagation();
                            setConfirmRemove({ id: member.id, name: member.name });
                          }
                        }}
                        aria-label={t("tripWorkspace.group.removeMember", "Удалить участника")}
                      >
                        <X size={14} />
                      </span>
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}

          {pendingInvites.length > 0 && (
            <div className={styles.pendingSection}>
              <div className={styles.pendingHead}>
                <h3>{t("tripWorkspace.group.pendingTitle", "Ожидают приглашения")}</h3>
                <button type="button" className={styles.textBtn} onClick={() => setPendingOpen(true)}>
                  {t("tripWorkspace.group.viewAll", "Показать все")}
                </button>
              </div>
              <ul className={styles.pendingList}>
                {pendingInvites.slice(0, 3).map((invite) => (
                  <li key={invite.email} className={styles.pendingRow}>
                    <Mail size={14} aria-hidden />
                    <span>{invite.email}</span>
                    {isOrganizer && (
                      <div className={styles.pendingActions}>
                        <button type="button" onClick={() => handleResendInvite(invite.email)}>
                          {t("tripWorkspace.group.resend", "Повторить")}
                        </button>
                        <button type="button" onClick={() => handleCancelInvite(invite.email)}>
                          {t("common.cancel", "Отмена")}
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <aside className={styles.sidebar}>
          <section className={styles.sideCard}>
            <h3>
              <Link2 size={16} aria-hidden />
              {t("tripWorkspace.group.inviteLink", "Ссылка-приглашение")}
            </h3>
            <p>{t("tripWorkspace.group.inviteLinkHint", "Поделитесь ссылкой — друзья смогут присоединиться к поездке.")}</p>
            <div className={styles.sideActions}>
              <Button size="sm" variant="outline" block leftIcon={<Copy size={14} />} onClick={handleCopyLink}>
                {t("tripWorkspace.group.copyLink", "Скопировать ссылку")}
              </Button>
              <Button size="sm" variant="outline" block leftIcon={<QrCode size={14} />} onClick={() => ensureAuth(() => setQrOpen(true))}>
                {t("tripWorkspace.group.showQr", "QR-код")}
              </Button>
            </div>
          </section>
        </aside>
      </div>

      {/* Invite modal */}
      <Modal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title={t("tripWorkspace.group.inviteTitle", "Пригласить в поездку")}
        subtitle={t("tripWorkspace.group.inviteHint", "Добавьте email участников или отправьте ссылку.")}
        size="sm"
        className={styles.inviteModal}
        headerClassName={modalStyles.headerCompact}
        bodyClassName={modalStyles.bodyCompact}
        footerClassName={modalStyles.footerCompact}
        footer={
          <div className={styles.modalFooter}>
            <Button variant="outline" leftIcon={<Copy size={14} />} onClick={handleCopyLink}>
              {t("tripWorkspace.group.copyLink", "Скопировать ссылку")}
            </Button>
            <Button variant="primary" disabled={!canSendInvites || sending} onClick={() => void handleSendInvites()}>
              {sending ? t("common.loading", "Загрузка…") : t("tripWorkspace.group.sendInvites", "Отправить приглашения")}
            </Button>
          </div>
        }
      >
        <div className={styles.emailRow}>
          <Input
            type="email"
            value={emailInput}
            onChange={(e) => setEmailInput(e.target.value)}
            placeholder="friend@example.com"
            iconLeft={<Mail size={15} />}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addEmail();
              }
            }}
          />
          <Button type="button" variant="outline" onClick={addEmail}>
            {t("tripWorkspace.group.addEmail", "Добавить")}
          </Button>
        </div>
        {inviteEmails.length > 0 && (
          <ul className={styles.emailList}>
            {inviteEmails.map((email) => (
              <li key={email}>
                <span>{email}</span>
                <button type="button" onClick={() => setInviteEmails((prev) => prev.filter((e) => e !== email))}>
                  <X size={14} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Modal>

      {/* Member profile popout */}
      <TripMemberProfileModal
        tripId={tripId}
        member={selectedMember}
        onClose={closeMemberModal}
        onMessageMember={openChatWithMember}
      />

      {/* Confirm remove */}
      <Modal
        open={!!confirmRemove}
        onClose={() => setConfirmRemove(null)}
        title={t("tripWorkspace.group.confirmRemoveTitle", "Удалить участника?")}
        size="sm"
        footer={
          <div className={styles.modalFooter}>
            <Button variant="outline" onClick={() => setConfirmRemove(null)}>
              {t("common.cancel", "Отмена")}
            </Button>
            <Button variant="danger" onClick={() => confirmRemove && void handleRemoveMember(confirmRemove.id)}>
              {t("common.delete", "Удалить")}
            </Button>
          </div>
        }
      >
        <p>{t("tripWorkspace.group.confirmRemoveBody", "{{name}} будет удалён из поездки.", { name: confirmRemove?.name ?? "" })}</p>
      </Modal>

      {/* Readiness breakdown */}
      <Modal
        open={readinessOpen}
        onClose={() => setReadinessOpen(false)}
        title={t("tripWorkspace.participants.readiness", "Готовность группы")}
        subtitle={`${avgReadiness}%`}
      >
        <ul className={styles.readinessList}>
          {members.map((member) => (
            <li key={member.id} className={styles.readinessRow}>
              <Avatar src={member.avatar} name={member.name} size="sm" />
              <div className={styles.readinessMain}>
                <span>{member.name}</span>
                <ProgressBar value={readinessScore(member.status)} size="sm" />
              </div>
              <span className={styles.readinessPct}>{readinessScore(member.status)}%</span>
            </li>
          ))}
        </ul>
      </Modal>

      {/* Pending invites modal */}
      <Modal
        open={pendingOpen}
        onClose={() => setPendingOpen(false)}
        title={t("tripWorkspace.group.pendingTitle", "Ожидают приглашения")}
        footer={
          <Button variant="primary" leftIcon={<UserPlus size={14} />} onClick={() => { setPendingOpen(false); setInviteOpen(true); }}>
            {t("tripWorkspace.group.inviteMore", "Пригласить ещё")}
          </Button>
        }
      >
        <ul className={styles.pendingList}>
          {pendingInvites.map((invite) => (
            <li key={invite.email} className={styles.pendingRow}>
              <Mail size={14} aria-hidden />
              <span>{invite.email}</span>
              {isOrganizer && (
                <div className={styles.pendingActions}>
                  <button type="button" onClick={() => handleResendInvite(invite.email)}>
                    <RefreshCw size={12} />
                    {t("tripWorkspace.group.resend", "Повторить")}
                  </button>
                  <button type="button" onClick={() => handleCancelInvite(invite.email)}>
                    {t("common.cancel", "Отмена")}
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </Modal>

      {/* Edit dates */}
      <Modal
        open={editDatesOpen}
        onClose={() => setEditDatesOpen(false)}
        title={t("tripWorkspace.group.editDates", "Даты поездки")}
        footer={
          <div className={styles.modalFooter}>
            <Button variant="outline" onClick={() => setEditDatesOpen(false)}>{t("common.cancel", "Отмена")}</Button>
            <Button variant="primary" disabled={saving} onClick={() => void handleSaveDates()}>{t("common.save", "Сохранить")}</Button>
          </div>
        }
      >
        <div className={styles.dateFields}>
          <Input label={t("tripWorkspace.group.startDate", "Начало")} type="date" value={draftStartDate} onChange={(e) => setDraftStartDate(e.target.value)} />
          <Input label={t("tripWorkspace.group.endDate", "Конец")} type="date" value={draftEndDate} min={draftStartDate || undefined} onChange={(e) => setDraftEndDate(e.target.value)} />
        </div>
      </Modal>

      <QRModal isOpen={qrOpen} onClose={() => setQrOpen(false)} tripId={tripId} tripName={trip.name} />
      {gate}
    </div>
  );
}

export function TripGroupView({ tripId }: { tripId: string }) {
  return <TripGroupContent tripId={tripId} />;
}
