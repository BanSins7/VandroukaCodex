"use client";

import { motion, AnimatePresence } from "motion/react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  X, Plus, Mail, Check, Clock, Edit2,
  MessageCircle, Users as UsersIcon, Crown, Shield, UserX,
  Calendar, Link as LinkIcon, Copy, QrCode, Settings2, StickyNote,
} from "lucide-react";
import { Button } from "./ui";
import { cn } from "../lib/utils";
import { showToast } from "../lib/toast";
import { useTripsStore, type TripMember, type PendingInvite, type MemberPreferences } from "../store/tripsStore";
import { useAuthStore } from "../store/authStore";
import { useAuthGate } from "../hooks/useAuthGate";
import { formatDisplayDate, toDateInputValue } from "../lib/dateUtils";
import { QRModal } from "./QRModal";
import styles from "./GroupManagement.module.scss";

interface GroupManagementProps {
  groupId: string;
  groupName: string;
  onUpdateGroup?: (name: string) => void;
  onOpenChat?: () => void;
  activeTab?: 'chat' | 'members' | 'info';
}

export function GroupManagement({ groupName, onUpdateGroup, onOpenChat, activeTab }: GroupManagementProps) {
  const { t, i18n } = useTranslation();
  const {
    trips, activeTrip: activeTripId,
    updateTrip, removeMember,
    removePendingInvite, sendInvites,
    updateMemberPreferences,
  } = useTripsStore();
  const { user } = useAuthStore();
  const { ensureAuth, gate } = useAuthGate(
    t("authGate.descGroup", "Создание групп и приглашение участников доступны только в аккаунте.")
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
  const [showInvitePanel, setShowInvitePanel] = useState(false);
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

  // ── Handlers ──────────────────────────────────────────────────────────────

  const handleSaveName = () => {
    if (!ensureAuth()) return;
    if (!editedName.trim() || !activeTrip) return;
    updateTrip(activeTrip.id, { name: editedName });
    onUpdateGroup?.(editedName);
    setIsEditingName(false);
    showToast.success(t("groupsExtra.nameUpdated", "Название обновлено"));
  };

  const handleSaveDetails = () => {
    if (!ensureAuth()) return;
    if (!activeTrip) return;

    // Date validation
    if (editedStartDate) {
      const d = new Date(editedStartDate);
      if (isNaN(d.getTime())) {
        showToast.error(t("groupsExtra.dateInvalid", "Введите корректную дату начала"));
        return;
      }
    }
    if (editedEndDate) {
      const d = new Date(editedEndDate);
      if (isNaN(d.getTime())) {
        showToast.error(t("groupsExtra.dateInvalid", "Введите корректную дату окончания"));
        return;
      }
    }
    if (editedStartDate && editedEndDate && editedStartDate > editedEndDate) {
      showToast.error(t("groupsExtra.dateError", "Дата начала не может быть позже даты окончания"));
      return;
    }
    updateTrip(activeTrip.id, {
      description: editedDescription,
      startDate: editedStartDate || undefined,
      endDate: editedEndDate || undefined,
    });
    setIsEditingDetails(false);
    showToast.success(t("groupsExtra.detailsUpdated", "Детали поездки обновлены"));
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
      showToast.success(t("groupsExtra.noteSaved", "Заметка сохранена"));
    } catch {
      showToast.error(t("common.saveFailed", "Не удалось сохранить"));
    } finally {
      setNoteSaving(false);
    }
  };

  const handleRemoveMember = (memberId: string) => {
    if (!ensureAuth()) return;
    if (!activeTrip || !isOrganizer) return;
    removeMember(activeTrip.id, memberId);
    showToast.success(t("groupsExtra.memberRemoved", "Участник удалён из группы"));
  };

  const handleAddEmail = () => {
    const email = currentEmail.trim().toLowerCase();
    if (!email || !email.includes("@")) return;
    if (inviteEmails.includes(email)) return;
    if (allMembers.some((m) => m.email.toLowerCase() === email)) {
      showToast.error(t("groupsExtra.alreadyMember", "Этот пользователь уже в группе"));
      return;
    }
    if (currentCount + inviteEmails.length >= maxMembers) {
      showToast.error(t("groupsExtra.limitReached", "Достигнут лимит: {{max}} участников", { max: maxMembers }));
      return;
    }
    setInviteEmails([...inviteEmails, email]);
    setCurrentEmail("");
  };

  const handleRemoveEmail = (email: string) => {
    setInviteEmails(inviteEmails.filter((e) => e !== email));
  };

  const handleSendInvites = async () => {
    if (!ensureAuth()) return;
    if (!activeTrip || inviteEmails.length === 0) return;
    try {
      await sendInvites(activeTrip.id, inviteEmails);
      setInviteEmails([]);
      setShowInvitePanel(false);
      showToast.success(t("groupsExtra.invitesSent", "Приглашения отправлены ({{count}})", { count: inviteEmails.length }));
    } catch {
      showToast.error(t("groupsExtra.inviteError", "Ошибка при отправке приглашений"));
    }
  };

  const handleCancelInvite = (email: string) => {
    if (!ensureAuth()) return;
    if (!activeTrip) return;
    removePendingInvite(activeTrip.id, email);
    showToast.success(t("groupsExtra.inviteCancelled", "Приглашение отозвано"));
  };

  const handleCopyInviteLink = () => {
    if (!ensureAuth()) return;
    if (!activeTrip) return;
    const link = `${window.location.origin}/join?trip=${activeTrip.id}`;
    navigator.clipboard?.writeText(link).then(() => {
      showToast.success(t("groupsExtra.linkCopied", "Ссылка скопирована"));
    }).catch(() => {
      showToast.error(t("groupsExtra.linkCopyError", "Не удалось скопировать ссылку"));
    });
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
    <div className={styles.container}>
      {/* Header */}
      <div className={styles.header}>
        <div className={styles.headerContent}>
          <div className={styles.groupIcon}>
            <UsersIcon size={24} />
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
                  aria-label={t("group.namePlaceholder")}
                  placeholder={t("group.namePlaceholder")}
                />
                <button type="button" onClick={handleSaveName} className={styles.iconBtn} aria-label={t("group.save")} title={t("group.save")}>
                  <Check size={18} />
                </button>
                <button type="button" onClick={() => setIsEditingName(false)} className={styles.iconBtn} aria-label={t("group.cancel")} title={t("group.cancel")}>
                  <X size={18} />
                </button>
              </div>
            ) : (
              <div className={styles.nameDisplay}>
                <h1>{activeTrip?.name ?? groupName}</h1>
                {isOrganizer && (
                  <button type="button" onClick={() => ensureAuth(() => setIsEditingName(true))} className={styles.editBtn} aria-label={t("group.editName")} title={t("group.editName")}>
                    <Edit2 size={16} />
                  </button>
                )}
              </div>
            )}
            <div className={styles.stats}>
              <span className={styles.statItem}>
                <UsersIcon size={14} />
                {currentCount} / {maxMembers} {t("groups.members", "участников")}
              </span>
              {(activeTrip?.startDate || activeTrip?.endDate) && (
                <span className={styles.statItem}>
                  <Calendar size={14} />
                  {formatDate(activeTrip.startDate)}
                  {activeTrip.endDate && ` — ${formatDate(activeTrip.endDate)}`}
                </span>
              )}
              <span className={cn(styles.statusBadge, currentCount >= maxMembers ? styles.full : styles.active)}>
                {currentCount >= maxMembers ? t("groupsExtra.groupFull", "Группа заполнена") : t("groupsExtra.groupActive", "Активна")}
              </span>
            </div>
          </div>
        </div>
        <div className={styles.headerActions}>
          {onOpenChat && (
            <Button type="button" onClick={() => ensureAuth(() => onOpenChat())} variant="outline" size="md">
              <MessageCircle size={18} /> {t("groupsExtra.openChat", "Открыть чат")}
            </Button>
          )}
          <Button
            type="button"
            onClick={() => ensureAuth(() => setShowInvitePanel(true))}
            disabled={currentCount >= maxMembers}
            size="md"
          >
            <Plus size={18} /> {t("groupsExtra.invite", "Пригласить")}
          </Button>
        </div>
      </div>

      {/* Trip Details */}
      {(activeTab === undefined || activeTab === 'info') && (
        <div className={styles.detailsSection}>
        <div className={styles.sectionHeader}>
          <h2>{t("groupsExtra.tripDetails", "Детали поездки")}</h2>
          <div className={styles.sectionHeaderRight}>
            <AnimatePresence mode="wait">
              {isEditingDetails ? (
                <motion.div
                  key="edit-actions"
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ duration: 0.15 }}
                  style={{ display: 'flex', gap: 8 }}
                >
                  <Button type="button" size="sm" onClick={handleSaveDetails}>
                    <Check size={14} /> {t("common.save", "Сохранить")}
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => setIsEditingDetails(false)}>
                    {t("common.cancel", "Отмена")}
                  </Button>
                </motion.div>
              ) : isOrganizer ? (
                <motion.div
                  key="edit-icon"
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ duration: 0.15 }}
                >
                  <button type="button" className={styles.editIconBtn} onClick={() => ensureAuth(handleStartEditDetails)} aria-label={t("groupsExtra.editDetails", "Редактировать детали поездки")} title={t("groupsExtra.editDetails", "Редактировать")}>
                    <Edit2 size={15} />
                  </button>
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>
        </div>

        {isEditingDetails ? (
          <div className={styles.detailsForm}>
            <div className={styles.formGroup}>
              <label htmlFor="trip-desc" className={styles.formLabel}>{t("groupsExtra.descriptionLabel", "Описание")}</label>
              <textarea
                id="trip-desc"
                className={styles.formTextarea}
                value={editedDescription}
                onChange={(e) => setEditedDescription(e.target.value)}
                placeholder={t("groupsExtra.descriptionPlaceholder", "Расскажите о поездке…")}
                rows={3}
              />
            </div>
            <div className={styles.formRow}>
              <div className={styles.formGroup}>
                <label htmlFor="trip-start" className={styles.formLabel}>{t("groupsExtra.startDate", "Дата начала")}</label>
                <input
                  id="trip-start"
                  type="date"
                  className={styles.formInput}
                  value={editedStartDate}
                  onChange={(e) => setEditedStartDate(e.target.value)}
                />
              </div>
              <div className={styles.formGroup}>
                <label htmlFor="trip-end" className={styles.formLabel}>{t("groupsExtra.endDate", "Дата окончания")}</label>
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
          </div>
        ) : (
          <div className={styles.detailsView}>
            {activeTrip?.description ? (
              <p className={styles.detailsDesc}>{activeTrip.description}</p>
            ) : (
              <p className={styles.detailsEmpty}>{t("groupsExtra.noDescription", "Описание не добавлено")}</p>
            )}
            <div className={styles.detailsMeta}>
              {activeTrip?.startDate ? (
                <span className={styles.detailsMetaItem}>
                  <Calendar size={13} />
                  {formatDate(activeTrip.startDate)}
                  {activeTrip.endDate && ` — ${formatDate(activeTrip.endDate)}`}
                </span>
              ) : (
                <span className={styles.detailsEmpty}>{t("groupsExtra.noDates", "Даты не указаны")}</span>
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
            {t("groupsExtra.groupNote", "Заметка организатора")}
          </h2>
          <div className={styles.sectionHeaderRight}>
            <AnimatePresence mode="wait">
              {isEditingNote ? (
                <motion.div
                  key="note-editing"
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ duration: 0.15 }}
                  style={{ display: 'flex', gap: 8 }}
                >
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleSaveNote}
                    disabled={noteSaving}
                  >
                    <Check size={14} /> {noteSaving ? "..." : t("common.save", "Сохранить")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setIsEditingNote(false)}
                  >
                    {t("common.cancel", "Отмена")}
                  </Button>
                </motion.div>
              ) : isOrganizer ? (
                <motion.div
                  key="note-icon"
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ duration: 0.15 }}
                >
                  <button
                    type="button"
                    className={styles.editIconBtn}
                    onClick={() => { setEditedNote(activeTrip?.note ?? ""); setIsEditingNote(true); }}
                    title={t("groupsExtra.editNote", "Редактировать заметку")}
                    aria-label={t("groupsExtra.editNote", "Редактировать заметку")}
                  >
                    <Edit2 size={14} />
                  </button>
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>
        </div>

        {isEditingNote ? (
          <div className={styles.noteForm}>
            <textarea
              className={styles.noteTextarea}
              value={editedNote}
              onChange={(e) => setEditedNote(e.target.value)}
              rows={4}
              placeholder={t("groupsExtra.notePlaceholder", "Добавьте заметку для участников группы...")}
            />
          </div>
        ) : (
          <p className={activeTrip?.note ? styles.noteText : styles.noteEmpty}>
            {activeTrip?.note || (
              isOrganizer
                ? t("groupsExtra.noteEmptyOrganizer", "Добавьте заметку для участников группы...")
                : t("groupsExtra.noteEmptyMember", "Организатор пока не добавил заметку")
            )}
          </p>
        )}
      </div>)}

      {/* Invite link */}
      {(activeTab === undefined || activeTab === 'info') && (
        <div className={styles.inviteLinkSection}>
        <div className={styles.inviteLinkContent}>
          <LinkIcon size={16} className={styles.inviteLinkIcon} />
          <div>
            <div className={styles.inviteLinkTitle}>{t("groupsExtra.inviteLink", "Ссылка-приглашение")}</div>
            <div className={styles.inviteLinkSub}>{t("groupsExtra.inviteLinkHint", "Поделитесь ссылкой, чтобы пригласить участников")}</div>
          </div>
        </div>
        <div className={styles.inviteLinkActions}>
          <button type="button" className={styles.copyLinkBtn} onClick={handleCopyInviteLink}>
            <Copy size={14} /> {t("groupsExtra.copyLink", "Скопировать")}
          </button>
          {activeTrip && (
            <button type="button" className={styles.qrBtn} onClick={() => ensureAuth(() => setQrOpen(true))} title="QR-код">
              <QrCode size={14} />
            </button>
          )}
        </div>
      </div>)}

      {/* Members Grid */}
      {(activeTab === undefined || activeTab === 'members') && (
        <div className={styles.membersSection}>
        <div className={styles.sectionHeader}>
          <h2>{t("groupsExtra.membersTitle", "Участники")} ({allMembers.length})</h2>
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
                  <img
                    src={member.avatar ?? `https://api.dicebear.com/7.x/avataaars/svg?seed=${member.email}`}
                    alt={member.name}
                    className={styles.avatar}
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
                  {member.role === "organizer" ? t("groupsExtra.organizer", "Организатор") : t("groupsExtra.member", "Участник")}
                </span>
                <div className={styles.memberActions}>
                  <button
                    type="button"
                    onClick={() => togglePrefs(member.id, member)}
                    className={cn(styles.prefsToggleBtn, expandedPrefs[member.id] && styles.active)}
                    title={t("group.preferences")}
                    aria-expanded={expandedPrefs[member.id] ?? false}
                    aria-label={t("group.memberPreferences")}
                  >
                    <Settings2 size={14} />
                  </button>
                  {isOrganizer && member.role !== "organizer" && (
                    <button
                      type="button"
                      onClick={() => handleRemoveMember(member.id)}
                      className={styles.removeBtn}
                      title={t("common.delete", "Удалить из группы")}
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
                        placeholder={t("group.placeholderDiet")}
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
                        placeholder={t("group.placeholderEquipment")}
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
                        placeholder={t("group.placeholderNotes")}
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    className={styles.prefsSaveBtn}
                    onClick={() => handleSavePrefs(member.id)}
                  >
                    <Check size={13} /> {t("common.save", "Сохранить")}
                  </button>
                </div>
              )}
            </motion.div>
          ))}
        </div>
      </div>)}

      {/* Invitations by status */}
      {(activeTab === undefined || activeTab === 'members') && (["pending", "accepted", "declined"] as const).map((status) => {
        const group = pendingInvites.filter((i) => i.status === status);
        if (group.length === 0) return null;
        const label =
          status === "pending"
            ? t("groupsExtra.pendingTitle", "Ожидают подтверждения")
            : status === "accepted"
            ? t("groupsExtra.acceptedTitle", "Приняли приглашение")
            : t("groupsExtra.declinedTitle", "Отклонили приглашение");
        return (
          <div key={status} className={styles.pendingSection}>
            <div className={styles.sectionHeader}>
              <h2>{label} ({group.length})</h2>
            </div>
            <div className={styles.pendingList}>
              {group.map((invite, idx) => (
                <motion.div
                  key={invite.email}
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: idx * 0.05 }}
                  className={styles.pendingItem}
                >
                  <div className={styles.pendingIcon}>
                    {status === "accepted" ? <Check size={20} /> : status === "declined" ? <X size={20} /> : <Mail size={20} />}
                  </div>
                  <div className={styles.pendingInfo}>
                    <h4>{invite.email}</h4>
                    <p>{t("groupsExtra.inviteSent", "Приглашение отправлено")} {invite.sentAt}</p>
                  </div>
                  <div className={styles.pendingStatus}>
                    {status === "pending" && <><Clock size={16} /><span>{t("groupsExtra.pending", "Ожидает")}</span></>}
                    {status === "accepted" && <><Check size={16} /><span>{t("groupsExtra.accepted", "Принято")}</span></>}
                    {status === "declined" && <><X size={16} /><span>{t("groupsExtra.declined", "Отклонено")}</span></>}
                  </div>
                  {isOrganizer && status === "pending" && (
                    <button
                      type="button"
                      onClick={() => handleCancelInvite(invite.email)}
                      className={styles.removeBtn}
                      title={t("groupsExtra.inviteCancelled", "Отозвать приглашение")}
                      aria-label={`${t("groupsExtra.inviteCancelled")} ${invite.email}`}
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
        {showInvitePanel && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className={styles.overlay}
            onClick={() => setShowInvitePanel(false)}
          >
            <motion.div
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 200 }}
              className={styles.invitePanel}
              onClick={(e) => e.stopPropagation()}
            >
              <div className={styles.panelHeader}>
                <div>
                  <h2>{t("groupsExtra.inviteTitle", "Пригласить участников")}</h2>
                  <p>{t("groupsExtra.inviteSubtitle", "Добавьте email адреса для отправки приглашений")}</p>
                </div>
                <button type="button" onClick={() => setShowInvitePanel(false)} className={styles.closeBtn} aria-label={t("common.close", "Закрыть")} title={t("common.close", "Закрыть")}>
                  <X size={24} />
                </button>
              </div>

              <div className={styles.panelContent}>
                {/* Invite link */}
                <div className={styles.panelInviteLink}>
                  <div className={styles.panelInviteLinkHeader}>
                    <LinkIcon size={16} />
                    <span>{t("groupsExtra.inviteLink", "Ссылка-приглашение")}</span>
                  </div>
                  <div className={styles.panelInviteLinkBody}>
                    <span className={styles.panelInviteLinkText}>
                      {activeTrip ? `${window.location.origin}/join?trip=${activeTrip.id}` : "—"}
                    </span>
                    <div className={styles.panelInviteLinkActions}>
                      <button
                        type="button"
                        className={styles.panelCopyLinkBtn}
                        onClick={handleCopyInviteLink}
                        title={t("groupsExtra.copyLink", "Скопировать")}
                      >
                        <Copy size={14} /> {t("groupsExtra.copyLink", "Скопировать")}
                      </button>
                      {activeTrip && (
                        <button
                          type="button"
                          className={styles.panelQrBtn}
                          onClick={() => ensureAuth(() => setQrOpen(true))}
                          title="QR-код"
                        >
                          <QrCode size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Remaining slots */}
                <div className={styles.slotsInfo}>
                  {t("groupsExtra.freeSlotsLabel", "Свободных мест:")} <strong>{maxMembers - currentCount - inviteEmails.length}</strong> {t("common.of", "из")} {maxMembers}
                </div>

                <div className={styles.inputGroup}>
                  <label htmlFor="invite-email">{t("groupsExtra.emailLabel", "Email адрес")}</label>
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
                    <label>{t("groupsExtra.addedCount", "Добавлено")} ({inviteEmails.length})</label>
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
                    <strong>{t("groupsExtra.privacyTitle", "Приватность")}</strong>
                    <p>{t("groupsExtra.privacyText", "Приглашённые участники получат email с защищённой ссылкой для присоединения к группе.")}</p>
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
                  <Mail size={20} /> {t("groupsExtra.sendInvites", "Отправить")} {inviteEmails.length > 0 && `(${inviteEmails.length})`}
                </Button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* QR Modal */}
      {activeTrip && (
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
