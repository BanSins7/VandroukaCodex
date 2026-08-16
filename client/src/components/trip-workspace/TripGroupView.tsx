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
  Archive,
  LogOut,
  ShieldCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslation } from "react-i18next";
import { QRModal } from "@/components/QRModal";
import { Avatar, Badge, Button, Input, Modal, ProgressBar } from "@/components/ui";
import modalStyles from "@/components/ui/Modal.module.scss";
import { formatDisplayDate, toDateInputValue } from "@/lib/dateUtils";
import { copyTextToClipboard } from "@/lib/clipboard";
import { showToast } from "@/lib/toast";
import { groupLifecycleCopy } from "@/lib/groupLifecycleCopy";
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
import { GroupBillingModePicker } from "./GroupBillingModePicker";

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
  const createInviteLink = useTripsStore((s) => s.createInviteLink);
  const resendInvite = useTripsStore((s) => s.resendInvite);
  const leaveTrip = useTripsStore((s) => s.leaveTrip);
  const setGroupStatus = useTripsStore((s) => s.setGroupStatus);
  const removePendingInvite = useTripsStore((s) => s.removePendingInvite);
  const removeMember = useTripsStore((s) => s.removeMember);
  const updateTrip = useTripsStore((s) => s.updateTrip);
  const { ensureAuth, gate } = useAuthGate(
    t("authGate.descGroup")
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
  const [lifecycleAction, setLifecycleAction] = useState<"leave" | "close" | "archive" | null>(null);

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

  const allInvites = trip?.pendingInvites ?? [];
  const pendingInvites = allInvites.filter((i) => i.status === "pending");

  const avgReadiness = members.length
    ? Math.round(members.reduce((sum, m) => sum + readinessScore(m.status), 0) / members.length)
    : 0;

  const role = trip?.permissions?.role ?? members.find((m) => m.id === user?.id)?.role;
  const isOrganizer = role === "organizer" || trip?.ownerId === user?.id;
  const isMember = role === "member";
  const isCurator = role === "curator";
  const groupStatus = trip?.groupStatus ?? "active";
  const groupActive = groupStatus === "active";
  const usedSlots = members.length + pendingInvites.length;
  const lifecycleCopy = groupLifecycleCopy(locale);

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
      showToast.error(t("tripWorkspace.group.invalidEmail"));
      return false;
    }
    if (inviteEmails.includes(email)) return false;
    if (members.some((m) => m.email.toLowerCase() === email)) {
      showToast.error(t("tripWorkspace.group.alreadyMember"));
      return false;
    }
    if (usedSlots + inviteEmails.length >= 8) {
      showToast.error(t("groupsExtra.limitReached", { max: 8 }));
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
        showToast.error(t("tripWorkspace.group.invalidEmail"));
        return null;
      }
      if (members.some((m) => m.email.toLowerCase() === email)) {
        showToast.error(t("tripWorkspace.group.alreadyMember"));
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
      if (isGuest) return;
      await sendInvites(trip.id, batch);
      if (isSolo) {
        await updateTrip(trip.id, { workspaceMode: "group" });
      }
      setInviteEmails([]);
      setEmailInput("");
      setInviteOpen(false);
      showToast.success(
        t("tripWorkspace.group.invitesSent", { count })
      );
    } catch {
      showToast.error(t("tripWorkspace.group.inviteError"));
    } finally {
      setSending(false);
    }
  };

  const handleCopyLink = async () => {
    if (!ensureAuth() || !trip) return;
    try {
      const link = await createInviteLink(trip.id);
      await copyTextToClipboard(link);
      showToast.success(t("tripWorkspace.group.linkCopied"));
    } catch {
      showToast.error(t("tripWorkspace.group.linkCopyError"));
    }
  };

  const handleRemoveMember = async (memberId: string) => {
    if (!ensureAuth() || !trip) return;
    await removeMember(trip.id, memberId);
    setConfirmRemove(null);
    closeMemberModal();
    showToast.success(t("tripWorkspace.group.memberRemoved"));
  };

  const handleCancelInvite = async (inviteId: string) => {
    if (!ensureAuth() || !trip) return;
    await removePendingInvite(trip.id, inviteId);
    showToast.success(t("tripWorkspace.group.inviteCancelled"));
  };

  const handleSendInviteAgain = async (inviteId: string, email: string | null) => {
    if (!ensureAuth() || !trip) return;
    try {
      await resendInvite(trip.id, inviteId);
      showToast.success(t("tripWorkspace.group.inviteSentAgain", { email: email ?? lifecycleCopy.linkInvite }));
    } catch {
      showToast.error(t("tripWorkspace.group.inviteError"));
    }
  };

  const handleLifecycleAction = async () => {
    if (!trip || !lifecycleAction) return;
    setSaving(true);
    try {
      if (lifecycleAction === "leave") {
        await leaveTrip(trip.id);
        router.replace(withLocale("/dashboard/trips", locale));
      } else {
        await setGroupStatus(trip.id, lifecycleAction === "close" ? "closed" : "archived");
      }
      setLifecycleAction(null);
    } finally {
      setSaving(false);
    }
  };

  const openEditDates = () => {
    setDraftStartDate(toDateInputValue(trip?.startDate));
    setDraftEndDate(toDateInputValue(trip?.endDate));
    setEditDatesOpen(true);
  };

  const handleSaveDates = async () => {
    if (!trip) return;
    if (draftStartDate && draftEndDate && draftStartDate > draftEndDate) {
      showToast.error(t("tripWorkspace.group.dateError"));
      return;
    }
    setSaving(true);
    try {
      await updateTrip(trip.id, {
        startDate: draftStartDate || undefined,
        endDate: draftEndDate || undefined,
      });
      setEditDatesOpen(false);
      showToast.success(t("tripWorkspace.group.datesSaved"));
    } finally {
      setSaving(false);
    }
  };

  const subtitleText = isSolo
    ? t("tripWorkspace.group.soloSubtitle")
    : t("tripWorkspace.group.subtitle");

  const datesControl = (
    <>
      {dateRange && (
        <button
          type="button"
          className={styles.datesBtn}
          onClick={() => isOrganizer ? ensureAuth(openEditDates) : showToast.info(t("tripWorkspace.group.datesViewOnly"))}
        >
          <Calendar size={14} aria-hidden />
          {dateRange}
          {isOrganizer && <Edit2 size={12} aria-hidden />}
        </button>
      )}
      {!dateRange && isOrganizer && (
        <button type="button" className={styles.datesBtn} onClick={() => ensureAuth(openEditDates)}>
          <Calendar size={14} aria-hidden />
          {t("tripWorkspace.group.addDates")}
        </button>
      )}
    </>
  );

  const inviteButton = isOrganizer && groupActive ? (
    <Button
      size="sm"
      variant="primary"
      leftIcon={<UserPlus size={16} />}
      data-alesya-target="group-invite"
      onClick={() => ensureAuth(() => setInviteOpen(true))}
      disabled={usedSlots >= 8}
    >
      {t("tripWorkspace.group.invite")}
    </Button>
  ) : null;

  if (!trip) {
    return null;
  }

  return (
    <div className={styles.root} data-trip-id={tripId}>
      <header className={styles.header}>
        <div className={styles.headerText}>
          <h1 className={styles.title}>{t("tripWorkspace.group.title")}</h1>
          <p className={styles.subtitle}>{subtitleText}</p>
          {isCurator && (
            <p className={styles.subtitle}><ShieldCheck size={14} aria-hidden /> {lifecycleCopy.curator}: {lifecycleCopy.curatorReadOnly}</p>
          )}
          {!groupActive && <p className={styles.subtitle}>{lifecycleCopy.readOnly}</p>}
          {datesControl}
        </div>
        {inviteButton}
      </header>

      <div className={styles.stats}>
        <button type="button" className={styles.statCard} onClick={scrollToMembers}>
          <span className={styles.statLabel}>{t("tripWorkspace.group.statsMembers")}</span>
          <strong className={styles.statValue}>{usedSlots} / 8</strong>
        </button>
        <button type="button" className={styles.statCard} onClick={() => setReadinessOpen(true)}>
          <span className={styles.statLabel}>{t("tripWorkspace.participants.readiness")}</span>
          <strong className={styles.statValue}>{avgReadiness}%</strong>
          <ProgressBar value={avgReadiness} size="sm" className={styles.statBar} />
        </button>
        <button
          type="button"
          className={styles.statCard}
          onClick={() => {
            if (!isOrganizer) return;
            if (pendingInvites.length > 0) {
              setPendingOpen(true);
            } else {
              ensureAuth(() => setInviteOpen(true));
            }
          }}
        >
          <span className={styles.statLabel}>{t("tripWorkspace.group.statsPending")}</span>
          <strong className={styles.statValue}>{pendingInvites.length}</strong>
        </button>
      </div>

      <div className={styles.sectionHead}>
        <h2>{t("tripWorkspace.group.membersTitle")}</h2>
      </div>

      <div className={styles.layout}>
        <section className={styles.main} ref={membersRef} id="trip-group-members" data-alesya-target="group-members">
          {isSolo ? (
            <div className={styles.soloCard}>
              <div className={styles.soloIcon}>
                <Users size={24} aria-hidden />
              </div>
              <h3>{t("tripWorkspace.group.soloTitle")}</h3>
              <p>{t("tripWorkspace.group.soloHint")}</p>
              {isOrganizer && groupActive && (
                <div className={styles.soloActions}>
                  <Button variant="primary" leftIcon={<Plus size={16} />} onClick={() => ensureAuth(() => setInviteOpen(true))}>
                    {t("tripWorkspace.inviteFriends")}
                  </Button>
                  <Button variant="outline" leftIcon={<Copy size={14} />} onClick={() => ensureAuth(() => setInviteOpen(true))}>
                    {t("tripWorkspace.group.copyLink")}
                  </Button>
                </div>
              )}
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
                            {t("tripWorkspace.participants.organizer")}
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
                        aria-label={t("tripWorkspace.group.removeMember")}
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
                <h3>{t("tripWorkspace.group.pendingTitle")}</h3>
                <button type="button" className={styles.textBtn} onClick={() => setPendingOpen(true)}>
                  {t("tripWorkspace.group.viewAll")}
                </button>
              </div>
              <ul className={styles.pendingList}>
                {pendingInvites.slice(0, 3).map((invite) => (
                  <li key={invite.id} className={styles.pendingRow}>
                    <Mail size={14} aria-hidden />
                    <span>{invite.email ?? lifecycleCopy.linkInvite}</span>
                    {isOrganizer && (
                      <div className={styles.pendingActions}>
                        <button type="button" onClick={() => void handleSendInviteAgain(invite.id, invite.email)}>
                          {t("tripWorkspace.group.sendAgain")}
                        </button>
                        <button type="button" onClick={() => void handleCancelInvite(invite.id)}>
                          {t("common.cancel")}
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
          {isOrganizer && groupActive && (
            <section className={styles.sideCard}>
              <h3>
                <Link2 size={16} aria-hidden />
                {t("tripWorkspace.group.inviteLink")}
              </h3>
              <p>{t("tripWorkspace.group.inviteLinkHint")}</p>
              <div className={styles.sideActions}>
                <Button size="sm" variant="outline" block leftIcon={<Copy size={14} />} onClick={() => ensureAuth(() => setInviteOpen(true))} disabled={usedSlots >= 8}>
                  {t("tripWorkspace.group.copyLink")}
                </Button>
                <Button size="sm" variant="outline" block leftIcon={<QrCode size={14} />} onClick={() => ensureAuth(() => setQrOpen(true))} disabled={usedSlots >= 8}>
                  {t("tripWorkspace.group.showQr")}
                </Button>
              </div>
            </section>
          )}
          {isOrganizer && (
            <section className={styles.sideCard}>
              <h3><Archive size={16} aria-hidden /> {groupActive ? lifecycleCopy.close : lifecycleCopy.restore}</h3>
              <p>{groupActive ? lifecycleCopy.closeConfirm : lifecycleCopy.readOnly}</p>
              <div className={styles.sideActions}>
                {groupActive ? (
                  <>
                    <Button size="sm" variant="outline" block onClick={() => setLifecycleAction("close")}>{lifecycleCopy.close}</Button>
                    <Button size="sm" variant="outline" block onClick={() => setLifecycleAction("archive")}>{lifecycleCopy.archive}</Button>
                  </>
                ) : (
                  <Button size="sm" variant="outline" block onClick={() => void setGroupStatus(trip.id, "active")}>{lifecycleCopy.restore}</Button>
                )}
              </div>
            </section>
          )}
          {isMember && (
            <section className={styles.sideCard}>
              <Button size="sm" variant="outline" block leftIcon={<LogOut size={14} />} onClick={() => setLifecycleAction("leave")}>
                {lifecycleCopy.leave}
              </Button>
            </section>
          )}
        </aside>
      </div>

      {/* Invite modal */}
      <Modal
        open={isOrganizer && groupActive && inviteOpen}
        onClose={() => setInviteOpen(false)}
        title={t("tripWorkspace.group.inviteTitle")}
        subtitle={t("tripWorkspace.group.inviteHint")}
        size="sm"
        className={styles.inviteModal}
        headerClassName={modalStyles.headerCompact}
        bodyClassName={modalStyles.bodyCompact}
        footerClassName={modalStyles.footerCompact}
        footer={
          <div className={styles.modalFooter}>
            <Button variant="outline" leftIcon={<Copy size={14} />} onClick={() => void handleCopyLink()}>
              {t("tripWorkspace.group.copyLink")}
            </Button>
            <Button variant="primary" disabled={!canSendInvites || sending} onClick={() => void handleSendInvites()}>
              {sending ? t("common.loading") : t("tripWorkspace.group.sendInvites")}
            </Button>
          </div>
        }
      >
        <GroupBillingModePicker tripId={tripId} disabled={sending} />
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
            {t("tripWorkspace.group.addEmail")}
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
        title={t("tripWorkspace.group.confirmRemoveTitle")}
        size="sm"
        footer={
          <div className={styles.modalFooter}>
            <Button variant="outline" onClick={() => setConfirmRemove(null)}>
              {t("common.cancel")}
            </Button>
            <Button variant="danger" onClick={() => confirmRemove && void handleRemoveMember(confirmRemove.id)}>
              {t("common.delete")}
            </Button>
          </div>
        }
      >
        <p>{t("tripWorkspace.group.confirmRemoveBody", { name: confirmRemove?.name ?? "" })}</p>
      </Modal>

      {/* Readiness breakdown */}
      <Modal
        open={readinessOpen}
        onClose={() => setReadinessOpen(false)}
        title={t("tripWorkspace.participants.readiness")}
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
        title={t("tripWorkspace.group.pendingTitle")}
        footer={
          <Button variant="primary" leftIcon={<UserPlus size={14} />} onClick={() => { setPendingOpen(false); setInviteOpen(true); }}>
            {t("tripWorkspace.group.inviteMore")}
          </Button>
        }
      >
        <ul className={styles.pendingList}>
          {allInvites.map((invite) => (
            <li key={invite.id} className={styles.pendingRow}>
              <Mail size={14} aria-hidden />
              <span>{invite.email ?? lifecycleCopy.linkInvite} · {invite.status}</span>
              {isOrganizer && invite.status !== "accepted" && (
                <div className={styles.pendingActions}>
                  <button type="button" onClick={() => void handleSendInviteAgain(invite.id, invite.email)}>
                    <RefreshCw size={12} />
                    {t("tripWorkspace.group.sendAgain")}
                  </button>
                  {invite.status === "pending" && <button type="button" onClick={() => void handleCancelInvite(invite.id)}>
                    {t("common.cancel")}
                  </button>}
                </div>
              )}
            </li>
          ))}
        </ul>
      </Modal>

      <Modal
        open={lifecycleAction !== null}
        onClose={() => !saving && setLifecycleAction(null)}
        title={lifecycleAction === "leave" ? lifecycleCopy.leave : lifecycleAction === "archive" ? lifecycleCopy.archive : lifecycleCopy.close}
        footer={
          <div className={styles.modalFooter}>
            <Button variant="outline" disabled={saving} onClick={() => setLifecycleAction(null)}>{t("common.cancel")}</Button>
            <Button variant="danger" disabled={saving} onClick={() => void handleLifecycleAction()}>{lifecycleCopy.confirm}</Button>
          </div>
        }
      >
        <p>{lifecycleAction === "leave" ? lifecycleCopy.leaveConfirm : lifecycleAction === "archive" ? lifecycleCopy.archiveConfirm : lifecycleCopy.closeConfirm}</p>
      </Modal>

      {/* Edit dates */}
      <Modal
        open={editDatesOpen}
        onClose={() => setEditDatesOpen(false)}
        title={t("tripWorkspace.group.editDates")}
        footer={
          <div className={styles.modalFooter}>
            <Button variant="outline" onClick={() => setEditDatesOpen(false)}>{t("common.cancel")}</Button>
            <Button variant="primary" disabled={saving} onClick={() => void handleSaveDates()}>{t("common.save")}</Button>
          </div>
        }
      >
        <div className={styles.dateFields}>
          <Input label={t("tripWorkspace.group.startDate")} type="date" value={draftStartDate} onChange={(e) => setDraftStartDate(e.target.value)} />
          <Input label={t("tripWorkspace.group.endDate")} type="date" value={draftEndDate} min={draftStartDate || undefined} onChange={(e) => setDraftEndDate(e.target.value)} />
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
