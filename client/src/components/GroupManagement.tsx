"use client";

import { motion, AnimatePresence } from "motion/react";
import { useRef, useState } from "react";
import { useAccessibleOverlay } from "@/hooks/useAccessibleOverlay";
import { useTranslation } from "react-i18next";
import {
  X, Plus, Mail, Check, Clock, Edit2,
  MessageCircle, Users as UsersIcon, Crown, Shield, UserX,
  Calendar, Link as LinkIcon, Copy, QrCode, Settings2, StickyNote,
} from "lucide-react";
import { Button, Avatar } from "./ui";
import { cn } from "../lib/utils";
import { showToast } from "../lib/toast";
import { useTripsStore, type TripMember, type PendingInvite, type MemberPreferences } from "../store/tripsStore";
import { useShallow } from "zustand/react/shallow";
import { useAuthStore } from "../store/authStore";
import { useAuthGate } from "../hooks/useAuthGate";
import { formatDisplayDate, toDateInputValue } from "../lib/dateUtils";
import { QRModal } from "./QRModal";
import { copyTextToClipboard } from "@/lib/clipboard";
import styles from "./GroupManagement.module.scss";

interface GroupManagementProps {
  groupId: string;
  groupName: string;
  onUpdateGroup?: (name: string) => void;
  onOpenChat?: () => void;
  activeTab?: 'chat' | 'members' | 'info';
  layout?: 'page' | 'embedded';
  showHeader?: boolean;
  showInvitePanel?: boolean;
  onInvitePanelChange?: (open: boolean) => void;
}

export function GroupManagement({
  groupName,
  onUpdateGroup,
  onOpenChat,
  activeTab,
  layout = 'page',
  showHeader = true,
  showInvitePanel: controlledInviteOpen,
  onInvitePanelChange,
}: GroupManagementProps) {
  const { t, i18n } = useTranslation();
  const {
    trips, activeTrip: activeTripId,
    updateTrip, removeMember,
    removePendingInvite, sendInvites,
    createInviteLink,
    updateMemberPreferences,
  } = useTripsStore(
    useShallow((s) => ({
      trips: s.trips,
      activeTrip: s.activeTrip,
      updateTrip: s.updateTrip,
      removeMember: s.removeMember,
      removePendingInvite: s.removePendingInvite,
      sendInvites: s.sendInvites,
      createInviteLink: s.createInviteLink,
      updateMemberPreferences: s.updateMemberPreferences,
    }))
  );
  const { user } = useAuthStore();
  const { ensureAuth, gate } = useAuthGate(
    t("authGate.descGroup")
  );

  const activeTrip = trips.find((t) => t.id === activeTripId) ?? null;

  const pendingInvites: PendingInvite[] = activeTrip?.pendingInvites ?? [];

  // After the server fix, members already includes the owner with role="organizer".
  // Build allMembers from the server list directly, ensuring the current user appears first.
  const allMembers: TripMember[] = [
    ...((activeTrip?.members ?? []).filter((m) => m.id === user?.id)),
    ...((activeTrip?.members ?? []).filter((m) => m.id !== user?.id)),
  ].map((m) =>
    m.id === user?.id
      ? { ...m, name: user?.name ?? m.name, email: user?.email ?? m.email, avatar: user?.avatar ?? m.avatar }
      : m
  );

  // ── Edit state ────────────────────────────────────────────────────────────
  const [isEditingName, setIsEditingName] = useState(false);
  const [editedName, setEditedName] = useState(groupName);
  const [isEditingDetails, setIsEditingDetails] = useState(false);
  const [editedDescription, setEditedDescription] = useState(activeTrip?.description ?? "");
  const [editedStartDate, setEditedStartDate] = useState(toDateInputValue(activeTrip?.startDate));
  const [editedEndDate, setEditedEndDate] = useState(toDateInputValue(activeTrip?.endDate));
  const [isEditingNote, setIsEditingNote] = useState(false);
  const [editedNote, setEditedNote] = useState(activeTrip?.note ?? "");
  const [noteSaving, setNoteSaving] = useState(false);

  // ── Invite state ──────────────────────────────────────────────────────────
  const [internalInviteOpen, setInternalInviteOpen] = useState(false);
  const invitePanelRef = useRef<HTMLDivElement>(null);
  const showInvitePanel = controlledInviteOpen ?? internalInviteOpen;
  const setShowInvitePanel = (open: boolean) => {
    onInvitePanelChange?.(open);
    if (controlledInviteOpen === undefined) {
      setInternalInviteOpen(open);
    }
  };
  const [inviteEmails, setInviteEmails] = useState<string[]>([]);
  const [currentEmail, setCurrentEmail] = useState("");
  const [qrOpen, setQrOpen] = useState(false);

  // ── Preferences state ─────────────────────────────────────────────────────
  const [expandedPrefs, setExpandedPrefs] = useState<Record<string, boolean>>({});
  const [editingPrefs, setEditingPrefs] = useState<Record<string, MemberPreferences>>({});

  const maxMembers = 8;
  const currentCount = allMembers.length + pendingInvites.filter((i) => i.status === "pending").length;
  // A user is the organizer only if the server confirms they own this trip.
  // Fall back to checking the role in the members list for newly fetched trips.
  const isOrganizer = activeTrip?.ownerId
    ? activeTrip.ownerId === user?.id
    : allMembers.find((m) => m.id === user?.id)?.role === "organizer";

  useAccessibleOverlay({
    open: Boolean(isOrganizer && showInvitePanel),
    containerRef: invitePanelRef,
    onClose: () => setShowInvitePanel(false),
  });

  // ── Handlers ──────────────────────────────────────────────────────────────

  const handleSaveName = () => {
    if (!ensureAuth()) return;
    if (!editedName.trim() || !activeTrip) return;
    updateTrip(activeTrip.id, { name: editedName });
    onUpdateGroup?.(editedName);
    setIsEditingName(false);
    showToast.success(t("groupsExtra.nameUpdated"));
  };

  const handleSaveDetails = () => {
    if (!ensureAuth()) return;
    if (!activeTrip) return;

    // Date validation
    if (editedStartDate) {
      const d = new Date(editedStartDate);
      if (isNaN(d.getTime())) {
        showToast.error(t("groupsExtra.dateInvalid"));
        return;
      }
    }
    if (editedEndDate) {
      const d = new Date(editedEndDate);
      if (isNaN(d.getTime())) {
        showToast.error(t("groupsExtra.dateInvalid"));
        return;
      }
    }
    if (editedStartDate && editedEndDate && editedStartDate > editedEndDate) {
      showToast.error(t("groupsExtra.dateError"));
      return;
    }
    updateTrip(activeTrip.id, {
      description: editedDescription,
      startDate: editedStartDate || undefined,
      endDate: editedEndDate || undefined,
    });
    setIsEditingDetails(false);
    showToast.success(t("groupsExtra.detailsUpdated"));
  };

  const handleStartEditDetails = () => {
    setEditedDescription(activeTrip?.description ?? "");
    setEditedStartDate(toDateInputValue(activeTrip?.startDate));
    setEditedEndDate(toDateInputValue(activeTrip?.endDate));
    setIsEditingDetails(true);
  };

  const handleSaveNote = async () => {
    if (!ensureAuth()) return;
    if (!activeTrip) return;
    setNoteSaving(true);
    try {
      await updateTrip(activeTrip.id, { note: editedNote });
      setIsEditingNote(false);
      showToast.success(t("groupsExtra.noteSaved"));
    } catch {
      showToast.error(t("common.saveFailed"));
    } finally {
      setNoteSaving(false);
    }
  };

  const handleRemoveMember = (memberId: string) => {
    if (!ensureAuth()) return;
    if (!activeTrip || !isOrganizer) return;
    removeMember(activeTrip.id, memberId);
    showToast.success(t("groupsExtra.memberRemoved"));
  };

  const handleAddEmail = () => {
    const email = currentEmail.trim().toLowerCase();
    if (!email || !email.includes("@")) return;
    if (inviteEmails.includes(email)) return;
    if (allMembers.some((m) => m.email.toLowerCase() === email)) {
      showToast.error(t("groupsExtra.alreadyMember"));
      return;
    }
    if (currentCount + inviteEmails.length >= maxMembers) {
      showToast.error(t("groupsExtra.limitReached", { max: maxMembers }));
      return;
    }
    setInviteEmails([...inviteEmails, email]);
    setCurrentEmail("");
  };

  const handleRemoveEmail = (email: string) => {
    setInviteEmails(inviteEmails.filter((e) => e !== email));
  };

  const handleCloseInvite = () => {
    setShowInvitePanel(false);
  };

  const handleSendInvites = async () => {
    if (!ensureAuth()) return;
    if (!activeTrip || inviteEmails.length === 0) return;
    try {
      await sendInvites(activeTrip.id, inviteEmails);
      setInviteEmails([]);
      handleCloseInvite();
      showToast.success(t("groupsExtra.invitesSent", { count: inviteEmails.length }));
    } catch {
      showToast.error(t("groupsExtra.inviteError"));
    }
  };

  const handleCancelInvite = (inviteId: string) => {
    if (!ensureAuth()) return;
    if (!activeTrip) return;
    void removePendingInvite(activeTrip.id, inviteId);
    showToast.success(t("groupsExtra.inviteCancelled"));
  };

  const handleCopyInviteLink = async () => {
    if (!ensureAuth()) return;
    if (!activeTrip) return;
    try {
      const link = await createInviteLink(activeTrip.id);
      await copyTextToClipboard(link);
      showToast.success(t("groupsExtra.linkCopied"));
    } catch {
      showToast.error(t("groupsExtra.linkCopyError"));
    }
  };

  const togglePrefs = (memberId: string, member: TripMember) => {
    if (!ensureAuth()) return;
    setExpandedPrefs((prev) => ({ ...prev, [memberId]: !prev[memberId] }));
    if (!editingPrefs[memberId]) {
      setEditingPrefs((prev) => ({
        ...prev,
        [memberId]: member.preferences ?? {
          dietaryRestrictions: "",
          activityLevel: "medium",
          bringing: "",
          notes: "",
        },
      }));
    }
  };

  const handleSavePrefs = (memberId: string) => {
    if (!ensureAuth()) return;
    if (!activeTrip || !editingPrefs[memberId]) return;
    updateMemberPreferences(activeTrip.id, memberId, editingPrefs[memberId]);
    showToast.success(t("groupManagementExtra.prefsSaved"));
  };

  const formatDate = (iso?: string) => {
    if (!iso) return null;
    return formatDisplayDate(iso, i18n.language);
  };

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className={cn(styles.container, layout === 'embedded' && styles.embedded)}>
      {/* Header */}
      {showHeader && (
      <div className={styles.header}>
        <div className={styles.headerContent}>
          <div className={styles.groupIcon}>
            <UsersIcon size={32} />
          </div>
          <div className={styles.headerInfo}>
            {isEditingName ? (
              <div className={styles.nameEdit}>
                <input
                  type="text"
                  value={editedName}
                  onChange={(e) => setEditedName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleSaveName();
                    if (e.key === "Escape") setIsEditingName(false);
                  }}
                  autoFocus
                  className={styles.nameInput}
                  aria-label={t("groupsExtra.groupName")}
                  placeholder={t("groupsExtra.groupName")}
                />
                <button type="button" onClick={handleSaveName} className={styles.iconBtn} aria-label={t("common.save")} title={t("common.save")}>
                  <Check size={18} />
                </button>
                <button type="button" onClick={() => setIsEditingName(false)} className={styles.iconBtn} aria-label={t("common.cancel")} title={t("common.cancel")}>
                  <X size={18} />
                </button>
              </div>
            ) : (
              <div className={styles.nameDisplay}>
                <h1>{activeTrip?.name ?? groupName}</h1>
                {isOrganizer && (
                  <button type="button" onClick={() => ensureAuth(() => setIsEditingName(true))} className={styles.editBtn} aria-label={t("groupsExtra.editGroupName")} title={t("groupsExtra.editGroupName")}>
                    <Edit2 size={16} />
                  </button>
                )}
              </div>
            )}
            <div className={styles.stats}>
              <span className={styles.statItem}>
                <UsersIcon size={14} />
                {currentCount} / {maxMembers} {t("groups.members")}
              </span>
              {(activeTrip?.startDate || activeTrip?.endDate) && (
                <span className={styles.statItem}>
                  <Calendar size={14} />
                  {formatDate(activeTrip.startDate)}
                  {activeTrip.endDate && ` — ${formatDate(activeTrip.endDate)}`}
                </span>
              )}
              <span className={cn(styles.statusBadge, currentCount >= maxMembers ? styles.full : styles.active)}>
                {currentCount >= maxMembers ? t("groupsExtra.groupFull") : t("groupsExtra.groupActive")}
              </span>
            </div>
          </div>
        </div>
        <div className={styles.headerActions}>
          {onOpenChat && (
            <Button type="button" onClick={() => ensureAuth(() => onOpenChat())} variant="outline" size="md">
              <MessageCircle size={18} /> {t("groupsExtra.openChat")}
            </Button>
          )}
          {isOrganizer && (
            <Button
              type="button"
              onClick={() => ensureAuth(() => setShowInvitePanel(true))}
              disabled={currentCount >= maxMembers}
              size="md"
            >
              <Plus size={18} /> {t("groupsExtra.invite")}
            </Button>
          )}
        </div>
      </div>
      )}

      {/* Trip Details */}
      {(activeTab === undefined || activeTab === 'info') && (
        <div className={styles.detailsSection}>
        <div className={styles.sectionHeader}>
          <h2>{t("groupsExtra.tripDetails")}</h2>
          {isOrganizer && !isEditingDetails && (
            <button type="button" className={styles.editIconBtn} onClick={() => ensureAuth(handleStartEditDetails)} aria-label={t("groupsExtra.editDetails")} title={t("groupsExtra.editDetails")}>
              <Edit2 size={15} />
            </button>
          )}
        </div>

        {isEditingDetails ? (
          <div className={styles.detailsForm}>
            <div className={styles.formGroup}>
              <label htmlFor="trip-desc" className={styles.formLabel}>{t("groupsExtra.descriptionLabel")}</label>
              <textarea
                id="trip-desc"
                className={styles.formTextarea}
                value={editedDescription}
                onChange={(e) => setEditedDescription(e.target.value)}
                placeholder={t("groupsExtra.descriptionPlaceholder")}
                rows={3}
              />
            </div>
            <div className={styles.formRow}>
              <div className={styles.formGroup}>
                <label htmlFor="trip-start" className={styles.formLabel}>{t("groupsExtra.startDate")}</label>
                <input
                  id="trip-start"
                  type="date"
                  className={styles.formInput}
                  value={editedStartDate}
                  onChange={(e) => setEditedStartDate(e.target.value)}
                />
              </div>
              <div className={styles.formGroup}>
                <label htmlFor="trip-end" className={styles.formLabel}>{t("groupsExtra.endDate")}</label>
                <input
                  id="trip-end"
                  type="date"
                  className={styles.formInput}
                  value={editedEndDate}
                  min={editedStartDate || undefined}
                  onChange={(e) => setEditedEndDate(e.target.value)}
                />
              </div>
            </div>
            <div className={styles.formActions}>
              <Button type="button" size="sm" onClick={handleSaveDetails}>
                <Check size={14} /> {t("common.save")}
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => setIsEditingDetails(false)}>
                {t("common.cancel")}
              </Button>
            </div>
          </div>
        ) : (
          <div className={styles.detailsView}>
            {activeTrip?.description ? (
              <p className={styles.detailsDesc}>{activeTrip.description}</p>
            ) : (
              <p className={styles.detailsEmpty}>{t("groupsExtra.noDescription")}</p>
            )}
            <div className={styles.detailsMeta}>
              {activeTrip?.startDate ? (
                <span className={styles.detailsMetaItem}>
                  <Calendar size={13} />
                  {formatDate(activeTrip.startDate)}
                  {activeTrip.endDate && ` — ${formatDate(activeTrip.endDate)}`}
                </span>
              ) : (
                <span className={styles.detailsEmpty}>{t("groupsExtra.noDates")}</span>
              )}
            </div>
          </div>
        )}
      </div>)}

      {/* Group Note */}
      {(activeTab === undefined || activeTab === 'info') && (
        <div className={styles.noteSection}>
        <div className={styles.sectionHeader}>
          <h2 className={styles.noteSectionTitle}>
            <StickyNote size={15} />
            {t("groupsExtra.groupNote")}
          </h2>
          {isOrganizer && !isEditingNote && (
            <button
              type="button"
              className={styles.editIconBtn}
              onClick={() => { setEditedNote(activeTrip?.note ?? ""); setIsEditingNote(true); }}
              title={t("groupsExtra.editNote")}
              aria-label={t("groupsExtra.editNote")}
            >
              <Edit2 size={14} />
            </button>
          )}
        </div>

        {isEditingNote ? (
          <div className={styles.noteForm}>
            <textarea
              className={styles.noteTextarea}
              value={editedNote}
              onChange={(e) => setEditedNote(e.target.value)}
              rows={4}
              placeholder={t("groupsExtra.notePlaceholder")}
            />
            <div className={styles.noteActions}>
              <Button
                type="button"
                size="sm"
                onClick={handleSaveNote}
                disabled={noteSaving}
              >
                <Check size={14} /> {noteSaving ? "..." : t("common.save")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setIsEditingNote(false)}
              >
                {t("common.cancel")}
              </Button>
            </div>
          </div>
        ) : (
          <p className={activeTrip?.note ? styles.noteText : styles.noteEmpty}>
            {activeTrip?.note || (
              isOrganizer
                ? t("groupsExtra.noteEmptyOrganizer")
                : t("groupsExtra.noteEmptyMember")
            )}
          </p>
        )}
      </div>)}

      {/* Invite link */}
      {isOrganizer && (activeTab === undefined || activeTab === 'info') && (
        <div className={styles.inviteLinkSection}>
        <div className={styles.inviteLinkContent}>
          <LinkIcon size={16} className={styles.inviteLinkIcon} />
          <div>
            <div className={styles.inviteLinkTitle}>{t("groupsExtra.inviteLink")}</div>
            <div className={styles.inviteLinkSub}>{t("groupsExtra.inviteLinkHint")}</div>
          </div>
        </div>
        <div className={styles.inviteLinkActions}>
          <button type="button" className={styles.copyLinkBtn} onClick={handleCopyInviteLink}>
            <Copy size={14} /> {t("groupsExtra.copyLink")}
          </button>
          {activeTrip && (
            <button type="button" className={styles.qrBtn} onClick={() => ensureAuth(() => setQrOpen(true))} title={t("qr.inviteTitle")}>
              <QrCode size={14} />
            </button>
          )}
        </div>
      </div>)}

      {/* Members Grid */}
      {(activeTab === undefined || activeTab === 'members') && (
        <div className={styles.membersSection}>
        <div className={styles.sectionHeader}>
          <h2>{t("groupsExtra.membersTitle")} ({allMembers.length})</h2>
        </div>
        <div className={styles.membersGrid}>
          {allMembers.map((member, index) => (
            <motion.div
              key={member.id}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.05 }}
              className={styles.memberCard}
            >
              <div className={styles.memberHeader}>
                <div className={styles.avatarWrapper}>
                  <Avatar
                    src={member.avatar ?? `https://api.dicebear.com/7.x/avataaars/svg?seed=${member.email}`}
                    name={member.name}
                    alt={member.name}
                    size="xl"
                  />
                  {member.role === "organizer" && (
                    <div className={styles.roleBadge}>
                      <Crown size={12} />
                    </div>
                  )}
                </div>
                <div className={styles.memberInfo}>
                  <h3>{member.name}</h3>
                  <p>{member.email || "—"}</p>
                </div>
              </div>
              <div className={styles.memberFooter}>
                <span className={cn(styles.roleLabel, member.role === "organizer" ? styles.admin : styles.member)}>
                  {member.role === "organizer" ? t("groupsExtra.organizer") : t("groupsExtra.member")}
                </span>
                <div className={styles.memberActions}>
                  <button
                    type="button"
                    onClick={() => togglePrefs(member.id, member)}
                    className={cn(styles.prefsToggleBtn, expandedPrefs[member.id] && styles.active)}
                    title={t("groupsExtra.preferences")}
                    aria-expanded={expandedPrefs[member.id] ?? false}
                    aria-label={t("groupsExtra.memberPreferences")}
                  >
                    <Settings2 size={14} />
                  </button>
                  {isOrganizer && member.role !== "organizer" && (
                    <button
                      type="button"
                      onClick={() => handleRemoveMember(member.id)}
                      className={styles.removeBtn}
                      title={t("common.delete")}
                      aria-label={`${t("common.delete")} ${member.name}`}
                    >
                      <UserX size={16} />
                    </button>
                  )}
                </div>
              </div>

              {/* Preferences panel */}
              {expandedPrefs[member.id] && editingPrefs[member.id] && (
                <div className={styles.prefsPanel}>
                  <div className={styles.prefsGrid}>
                    <div className={styles.prefsField}>
                      <label className={styles.prefsLabel}>{t("groupManagementExtra.prefsDiet")}</label>
                      <input
                        type="text"
                        className={styles.prefsInput}
                        value={editingPrefs[member.id].dietaryRestrictions}
                        onChange={(e) =>
                          setEditingPrefs((prev) => ({
                            ...prev,
                            [member.id]: { ...prev[member.id], dietaryRestrictions: e.target.value },
                          }))
                        }
                        placeholder={t("groupManagementExtra.dietPlaceholder")}
                      />
                    </div>
                    <div className={styles.prefsField}>
                      <label className={styles.prefsLabel}>{t("groupManagementExtra.prefsActivity")}</label>
                      <select
                        className={styles.prefsSelect}
                        value={editingPrefs[member.id].activityLevel}
                        onChange={(e) =>
                          setEditingPrefs((prev) => ({
                            ...prev,
                            [member.id]: {
                              ...prev[member.id],
                              activityLevel: e.target.value as MemberPreferences["activityLevel"],
                            },
                          }))
                        }
                      >
                        <option value="low">{t("groupManagementExtra.prefsActivityLow")}</option>
                        <option value="medium">{t("groupManagementExtra.prefsActivityMedium")}</option>
                        <option value="high">{t("groupManagementExtra.prefsActivityHigh")}</option>
                      </select>
                    </div>
                    <div className={styles.prefsField}>
                      <label className={styles.prefsLabel}>{t("groupManagementExtra.prefsBringing")}</label>
                      <input
                        type="text"
                        className={styles.prefsInput}
                        value={editingPrefs[member.id].bringing}
                        onChange={(e) =>
                          setEditingPrefs((prev) => ({
                            ...prev,
                            [member.id]: { ...prev[member.id], bringing: e.target.value },
                          }))
                        }
                        placeholder={t("groupManagementExtra.bringingPlaceholder")}
                      />
                    </div>
                    <div className={cn(styles.prefsField, styles.prefsFieldFull)}>
                      <label className={styles.prefsLabel}>{t("groupManagementExtra.prefsNotes")}</label>
                      <textarea
                        className={styles.prefsTextarea}
                        value={editingPrefs[member.id].notes}
                        onChange={(e) =>
                          setEditingPrefs((prev) => ({
                            ...prev,
                            [member.id]: { ...prev[member.id], notes: e.target.value },
                          }))
                        }
                        rows={2}
                        placeholder={t("groupManagementExtra.notesPlaceholder")}
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    className={styles.prefsSaveBtn}
                    onClick={() => handleSavePrefs(member.id)}
                  >
                    <Check size={13} /> {t("common.save")}
                  </button>
                </div>
              )}
            </motion.div>
          ))}
        </div>
      </div>)}

      {/* Invitations by status */}
      {isOrganizer && (activeTab === undefined || activeTab === 'members') && (["pending", "accepted", "declined", "revoked", "expired"] as const).map((status) => {
        const group = pendingInvites.filter((i) => i.status === status);
        if (group.length === 0) return null;
        const label =
          status === "pending"
            ? t("groupsExtra.pendingTitle")
            : status === "accepted"
            ? t("groupsExtra.acceptedTitle")
            : status === "declined"
            ? t("groupsExtra.declinedTitle")
            : status;
        return (
          <div key={status} className={styles.pendingSection}>
            <div className={styles.sectionHeader}>
              <h2>{label} ({group.length})</h2>
            </div>
            <div className={styles.pendingList}>
              {group.map((invite, idx) => (
                <motion.div
                  key={invite.id}
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: idx * 0.05 }}
                  className={styles.pendingItem}
                >
                  <div className={styles.pendingIcon}>
                    {status === "accepted" ? <Check size={20} /> : status === "declined" ? <X size={20} /> : <Mail size={20} />}
                  </div>
                  <div className={styles.pendingInfo}>
                    <h4>{invite.email ?? t("tripWorkspace.group.inviteLink")}</h4>
                    <p>{t("groupsExtra.inviteSent")} {invite.createdAt}</p>
                  </div>
                  <div className={styles.pendingStatus}>
                    {status === "pending" && <><Clock size={16} /><span>{t("groupsExtra.pending")}</span></>}
                    {status === "accepted" && <><Check size={16} /><span>{t("groupsExtra.accepted")}</span></>}
                    {status === "declined" && <><X size={16} /><span>{t("groupsExtra.declined")}</span></>}
                  </div>
                  {isOrganizer && status === "pending" && (
                    <button
                      type="button"
                      onClick={() => handleCancelInvite(invite.id)}
                      className={styles.removeBtn}
                      title={t("groupsExtra.inviteCancelled")}
                      aria-label={`${t("groupsExtra.inviteCancelled")} ${invite.email ?? ""}`}
                    >
                      <X size={14} />
                    </button>
                  )}
                </motion.div>
              ))}
            </div>
          </div>
        );
      })}

      {/* Invite Panel */}
      <AnimatePresence>
        {isOrganizer && showInvitePanel && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className={styles.overlay}
            onClick={handleCloseInvite}
          >
            <motion.div
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 200 }}
              ref={invitePanelRef}
              role="dialog"
              aria-modal="true"
              aria-label={t("groupsExtra.inviteTitle")}
              tabIndex={-1}
              className={styles.invitePanel}
              onClick={(e) => e.stopPropagation()}
            >
              <div className={styles.panelHeader}>
                <div>
                  <h2>{t("groupsExtra.inviteTitle")}</h2>
                  <p>{t("groupsExtra.inviteSubtitle")}</p>
                </div>
                <button type="button" onClick={handleCloseInvite} className={styles.closeBtn} aria-label={t("common.close")} title={t("common.close")}>
                  <X size={24} />
                </button>
              </div>

              <div className={styles.panelContent}>
                {/* Remaining slots */}
                <div className={styles.slotsInfo}>
                  {t("groupsExtra.freeSlotsLabel")} <strong>{maxMembers - currentCount - inviteEmails.length}</strong> {t("common.of")} {maxMembers}
                </div>

                <div className={styles.inputGroup}>
                  <label htmlFor="invite-email">{t("groupsExtra.emailLabel")}</label>
                  <div className={styles.inputRow}>
                    <input
                      id="invite-email"
                      type="email"
                      value={currentEmail}
                      onChange={(e) => setCurrentEmail(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && handleAddEmail()}
                      placeholder="example@mail.com"
                      className={styles.emailInput}
                      disabled={currentCount + inviteEmails.length >= maxMembers}
                    />
                    <Button
                      type="button"
                      onClick={handleAddEmail}
                      size="sm"
                      disabled={currentCount + inviteEmails.length >= maxMembers}
                    >
                      <Plus size={18} />
                    </Button>
                  </div>
                </div>

                {inviteEmails.length > 0 && (
                  <div className={styles.emailList}>
                    <label>{t("groupsExtra.addedCount")} ({inviteEmails.length})</label>
                    <div className={styles.emails}>
                      {inviteEmails.map((email) => (
                        <motion.div
                          key={email}
                          initial={{ opacity: 0, scale: 0.9 }}
                          animate={{ opacity: 1, scale: 1 }}
                          exit={{ opacity: 0, scale: 0.9 }}
                          className={styles.emailChip}
                        >
                          <Mail size={14} />
                          <span>{email}</span>
                          <button
                            type="button"
                            onClick={() => handleRemoveEmail(email)}
                            className={styles.removeChipBtn}
                            aria-label={`${t("common.delete")} ${email}`}
                            title={`${t("common.delete")} ${email}`}
                          >
                            <X size={14} />
                          </button>
                        </motion.div>
                      ))}
                    </div>
                  </div>
                )}

                <div className={styles.infoBox}>
                  <Shield size={18} />
                  <div>
                    <strong>{t("groupsExtra.privacyTitle")}</strong>
                    <p>{t("groupsExtra.privacyText")}</p>
                  </div>
                </div>
              </div>

              <div className={styles.panelFooter}>
                <Button
                  type="button"
                  onClick={handleSendInvites}
                  disabled={inviteEmails.length === 0}
                  size="lg"
                >
                  <Mail size={20} /> {t("groupsExtra.sendInvites")} {inviteEmails.length > 0 && `(${inviteEmails.length})`}
                </Button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* QR Modal */}
      {isOrganizer && activeTrip && (
        <QRModal
          isOpen={qrOpen}
          onClose={() => setQrOpen(false)}
          tripId={activeTrip.id}
          tripName={activeTrip.name}
        />
      )}

      {gate}
    </div>
  );
}
