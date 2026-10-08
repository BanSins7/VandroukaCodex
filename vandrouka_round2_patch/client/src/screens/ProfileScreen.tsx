"use client";

import {
  Bell,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  HelpCircle,
  KeyRound,
  LogOut,
  Mail,
  MapPin,
  RotateCcw,
  Save,
  Send,
  Shield,
  Ticket,
  Trash2,
  UserRound,
  WalletCards,
} from "lucide-react";
import { type ChangeEvent, type FormEvent, type ReactNode, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { useAuthStore } from "@/store/authStore";
import {
  type PrivacySettings,
  type ProfileData,
  type ProfileSection,
  type SecuritySettings,
  useProfileStore,
} from "@/store/profileStore";
import { useFriendsStore } from "@/store/friendsStore";
import { DEFAULT_LOCALE, getLocaleFromPath, withLocale } from "@/i18n/locales";
import { api, ApiError } from "@/lib/apiClient";
import { cn } from "@/lib/utils";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { ThemeToggle } from "@/components/ui/ThemeSwitcher";
import { BillingDashboard } from "@/components/BillingDashboard";
import styles from "./ProfileScreen.module.scss";

type ProfileNavItem = { id: ProfileSection; labelKey: string; shortLabelKey: string; icon: React.ReactNode; path: string };

const SECTION_ROUTES: ProfileNavItem[] = [
  { id: "overview", labelKey: "profileScreen.nav.overview", shortLabelKey: "profileScreen.navShort.overview", icon: <UserRound size={18} />, path: "/dashboard/profile" },
  { id: "security", labelKey: "profileScreen.nav.security", shortLabelKey: "profileScreen.navShort.security", icon: <KeyRound size={18} />, path: "/dashboard/profile/security" },
  { id: "billing", labelKey: "profileScreen.nav.billing", shortLabelKey: "profileScreen.navShort.billing", icon: <WalletCards size={18} />, path: "/dashboard/profile/billing" },
  { id: "notifications", labelKey: "profileScreen.nav.notifications", shortLabelKey: "profileScreen.navShort.notifications", icon: <Bell size={18} />, path: "/dashboard/profile/notifications" },
  { id: "support", labelKey: "profileScreen.nav.support", shortLabelKey: "profileScreen.navShort.support", icon: <HelpCircle size={18} />, path: "/dashboard/profile/support" },
];

const SECTION_LABELS: Record<ProfileSection, string> = {
  overview: "profileScreen.nav.overview",
  edit: "profileScreen.quickEdit",
  security: "profileScreen.nav.security",
  billing: "profileScreen.nav.billing",
  notifications: "profileScreen.nav.notifications",
  privacy: "profileScreen.nav.privacy",
  support: "profileScreen.nav.support",
  danger: "profileScreen.nav.danger",
};

function initials(name?: string, fallback = "VT") {
  return (name || fallback)
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("") || "VT";
}

function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className={styles.field}>
      <span>{label}</span>
      {children}
    </label>
  );
}

function Toggle({
  label,
  desc,
  checked,
  onChange,
}: {
  label: string;
  desc: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <button type="button" className={styles.toggleRow} onClick={() => onChange(!checked)}>
      <span>
        <strong>{label}</strong>
        <small>{desc}</small>
      </span>
      <i className={cn(styles.switch, checked && styles.switchOn)}><b /></i>
    </button>
  );
}

function SectionNav({ active }: { active: ProfileSection }) {
  const router = useRouter();
  const pathname = usePathname();
  const { t } = useTranslation();
  const locale = getLocaleFromPath(pathname ?? "") ?? DEFAULT_LOCALE;

  return (
    <nav className={styles.sectionNav} aria-label={t("profileScreen.sectionsAria")}>
      {SECTION_ROUTES.map((item) => (
        <button
          key={item.id}
          type="button"
          className={cn(styles.sectionNavItem, active === item.id && styles.active)}
          onClick={() => router.push(withLocale(item.path, locale))}
        >
          {item.icon}
          <span>{t(item.labelKey)}</span>
          <ChevronRight size={16} />
        </button>
      ))}
    </nav>
  );
}

function ProfileHeader({
  profile,
  onAvatar,
}: {
  profile: ProfileData;
  onAvatar: (event: ChangeEvent<HTMLInputElement>) => void;
}) {
  const { t } = useTranslation();
  const avatarStyle = profile.avatar ? { backgroundImage: `url("${profile.avatar}")` } : undefined;
  const coverStyle = profile.cover
    ? { backgroundImage: `linear-gradient(0deg, rgba(29,18,27,.45), rgba(29,18,27,.08)), url("${profile.cover}")` }
    : undefined;

  return (
    <section className={styles.profileHero}>
      <div className={styles.cover} style={coverStyle} />
      <div className={styles.heroBody}>
        <label className={styles.avatarUpload}>
          <i className={profile.avatar ? undefined : styles.avatarFallback} style={avatarStyle} aria-label={t("profileScreen.avatarAria", { name: profile.name || t("profileScreen.traveler") })}>
            {!profile.avatar && initials(profile.name, t("profileScreen.initialsFallback"))}
          </i>
          <span><Camera size={18} /></span>
          <input type="file" accept="image/*" onChange={onAvatar} />
        </label>
        <div className={styles.heroText}>
          <h1>{profile.name || t("profileScreen.traveler")}</h1>
          <p><Mail size={17} />{profile.email || t("profileScreen.emailNotSet")}</p>
          <p><MapPin size={17} />{profile.homeCity || t("profileScreen.homeCityNotSet")}</p>
        </div>
        <ThemeToggle className={styles.heroThemeToggle} />
      </div>
    </section>
  );
}

function OverviewSection() {
  const { t } = useTranslation();
  const friendsCount = useFriendsStore((state) => state.friends.length);
  const loadRemoteFriends = useFriendsStore((state) => state.loadRemoteFriends);

  useEffect(() => {
    void loadRemoteFriends();
  }, [loadRemoteFriends]);

  return (
    <div className={styles.stack}>
      <div className={styles.statsGrid}>
        <article className={styles.statCard}>
          <strong>{friendsCount}</strong>
          <span>{t("profileScreen.friends")}</span>
        </article>
      </div>
      <section className={styles.card}>
        <LanguageSwitcher />
      </section>
    </div>
  );
}

function EditProfileSection({
  setStatus,
  embedded = false,
  onDone,
}: {
  setStatus: (message: string) => void;
  embedded?: boolean;
  onDone?: () => void;
}) {
  const { t } = useTranslation();
  const { profile } = useProfileStore();
  const [draft, setDraft] = useState(profile);
  const [saving, setSaving] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft.name.trim()) return setStatus(t("profileScreen.status.nameRequired"));
    if (!/^\S+@\S+\.\S+$/.test(draft.email)) return setStatus(t("profileScreen.status.validEmailRequired"));
    setSaving(true);
    setStatus("");
    try {
      const response = await api.patch<{ profile?: ProfileData; security?: SecuritySettings }>("/profile", { profile: draft });
      const saved = response.profile ? { ...draft, ...response.profile } : draft;
      useProfileStore.setState((state) => ({
        profile: { ...state.profile, ...saved },
        security: response.security ? { ...state.security, ...response.security } : state.security,
        deletedAt: null,
      }));
      useAuthStore.setState((state) => ({
        user: state.user
          ? {
              ...state.user,
              name: saved.name,
              email: saved.email,
              avatar: saved.avatar,
              isVerified: response.security?.emailVerified ?? state.user.isVerified,
            }
          : state.user,
      }));
      setDraft(saved);
      setStatus(t("profileScreen.status.profileSaved"));
      onDone?.();
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) setStatus(t("profileScreen.status.emailInUse"));
      else setStatus(t("common.saveFailed"));
    } finally {
      setSaving(false);
    }
  }

  function cancel() {
    setDraft(profile);
    setStatus("");
    onDone?.();
  }

  return (
    <form className={cn(styles.formGrid, embedded && styles.inlineFormGrid)} onSubmit={save}>
      <Field label={t("profileScreen.fields.name")}><input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></Field>
      <Field label={t("profileScreen.fields.email")}><input type="email" value={draft.email} onChange={(event) => setDraft({ ...draft, email: event.target.value })} /></Field>
      <Field label={t("profileScreen.fields.homeCity")}><input value={draft.homeCity} onChange={(event) => setDraft({ ...draft, homeCity: event.target.value })} /></Field>
      <Field label={t("profileScreen.fields.bio")}><textarea value={draft.bio} onChange={(event) => setDraft({ ...draft, bio: event.target.value })} /></Field>
      <div className={styles.formActions}>
        <button type="submit" className={styles.primaryBtn} disabled={saving}><Save size={18} />{saving ? t("common.loading") : t("profileScreen.saveProfile")}</button>
        <button type="button" className={styles.secondaryBtn} onClick={cancel}><RotateCcw size={18} />{t("profileScreen.cancelChanges")}</button>
      </div>
    </form>
  );
}

function SecuritySection({ setStatus }: { setStatus: (message: string) => void }) {
  const { t } = useTranslation();
  const router = useRouter();
  const pathname = usePathname();
  const locale = getLocaleFromPath(pathname ?? "") ?? DEFAULT_LOCALE;
  const { security } = useProfileStore();
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const [sendingVerification, setSendingVerification] = useState(false);
  const emailVerified = user?.isVerified ?? security.emailVerified;

  async function sendVerificationAgain() {
    if (emailVerified || sendingVerification) return;
    setSendingVerification(true);
    try {
      const response = await fetch("/api/auth/verification-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: user?.email }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? t("auth.verifyError"));
      setStatus(data.message ?? t("auth.verifyCodeSent"));
    } catch (error) {
      setStatus(error instanceof Error ? error.message : t("auth.verifyError"));
    } finally {
      setSendingVerification(false);
    }
  }

  return (
    <div className={styles.stack}>
      <section className={styles.card}>
        <div className={styles.settingRow}>
          <span><strong>{t("profileScreen.security.emailVerification")}</strong><small>{emailVerified ? t("profileScreen.security.emailConfirmed") : t("profileScreen.security.emailNotConfirmed")}</small></span>
          <button type="button" className={styles.secondaryBtn} disabled={emailVerified || sendingVerification} onClick={sendVerificationAgain}>
            <CheckCircle2 size={18} />{emailVerified ? t("profileScreen.security.verified") : sendingVerification ? t("common.loading") : t("profileScreen.security.verify")}
          </button>
        </div>
      </section>
      <section className={styles.accountLinks}>
        <button type="button" onClick={() => router.push(withLocale("/dashboard/profile/privacy", locale))}><Shield size={18} /><span>{t("profileScreen.nav.privacy")}</span><ChevronRight size={16} /></button>
        <button type="button" onClick={() => router.push(withLocale("/dashboard/profile/danger", locale))}><Trash2 size={18} /><span>{t("profileScreen.nav.danger")}</span><ChevronRight size={16} /></button>
      </section>
      <button type="button" className={styles.secondaryBtn} onClick={async () => { await logout(); router.replace(withLocale("/auth", locale)); }}><LogOut size={18} />{t("profileScreen.security.logoutCurrent")}</button>
    </div>
  );
}

function BillingSection({ setStatus: _setStatus }: { setStatus: (message: string) => void }) {
  return <BillingDashboard />;
}

function NotificationsSection({ setStatus }: { setStatus: (message: string) => void }) {
  const { t } = useTranslation();
  const notifications = useProfileStore((state) => state.notifications);
  const [savingKey, setSavingKey] = useState<keyof typeof notifications | null>(null);

  async function setPreference(key: keyof typeof notifications, value: boolean) {
    if (savingKey) return;
    setSavingKey(key);
    setStatus("");
    try {
      const response = await api.patch<{ notifications?: typeof notifications }>("/profile", {
        notifications: { [key]: value },
      });
      useProfileStore.setState((state) => ({
        notifications: {
          ...state.notifications,
          ...(response.notifications ?? { [key]: value }),
        },
      }));
      setStatus(t("profileScreen.status.notificationsSaved"));
    } catch {
      setStatus(t("common.saveFailed"));
    } finally {
      setSavingKey(null);
    }
  }

  return (
    <section className={styles.card} aria-busy={Boolean(savingKey)}>
      <Toggle label={t("profileScreen.notifications.email")} desc={t("profileScreen.notifications.emailDesc")} checked={notifications.email} onChange={(value) => void setPreference("email", value)} />
      <Toggle label={t("profileScreen.notifications.push")} desc={t("profileScreen.notifications.pushDesc")} checked={notifications.push} onChange={(value) => void setPreference("push", value)} />
      <Toggle label={t("profileScreen.notifications.tripReminders")} desc={t("profileScreen.notifications.tripRemindersDesc")} checked={notifications.tripReminders} onChange={(value) => void setPreference("tripReminders", value)} />
      <Toggle label={t("profileScreen.notifications.friendInvites")} desc={t("profileScreen.notifications.friendInvitesDesc")} checked={notifications.friendInvites} onChange={(value) => void setPreference("friendInvites", value)} />
      <Toggle label={t("profileScreen.notifications.alesyaSuggestions")} desc={t("profileScreen.notifications.alesyaSuggestionsDesc")} checked={notifications.alesyaSuggestions} onChange={(value) => void setPreference("alesyaSuggestions", value)} />
    </section>
  );
}

function PrivacySection({ setStatus }: { setStatus: (message: string) => void }) {
  const { t } = useTranslation();
  const { privacy, exportRemoteProfile } = useProfileStore();
  const [draft, setDraft] = useState(privacy);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus("");
    try {
      const response = await api.patch<{ privacy?: PrivacySettings }>("/profile", { privacy: draft });
      const saved = response.privacy ? { ...draft, ...response.privacy } : draft;
      useProfileStore.setState((state) => ({ privacy: { ...state.privacy, ...saved } }));
      setDraft(saved);
      setStatus(t("profileScreen.status.privacySaved"));
    } catch {
      setStatus(t("common.saveFailed"));
    }
  }

  async function downloadExport() {
    const blob = new Blob([await exportRemoteProfile()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "vandrouka-profile-export.json";
    link.click();
    URL.revokeObjectURL(url);
    setStatus(t("profileScreen.status.exportDownloaded"));
  }

  return (
    <form className={styles.formGrid} onSubmit={save}>
      <Field label={t("profileScreen.privacy.profileVisibility")}>
        <select value={draft.profileVisibility} onChange={(event) => setDraft({ ...draft, profileVisibility: event.target.value as PrivacySettings["profileVisibility"] })}>
          <option value="Public">{t("profileScreen.visibility.Public")}</option>
          <option value="Friends">{t("profileScreen.visibility.Friends")}</option>
          <option value="Private">{t("profileScreen.visibility.Private")}</option>
        </select>
      </Field>
      <Field label={t("profileScreen.privacy.sharedTripsVisibility")}>
        <select value={draft.sharedTripsVisibility} onChange={(event) => setDraft({ ...draft, sharedTripsVisibility: event.target.value as PrivacySettings["sharedTripsVisibility"] })}>
          <option value="Friends">{t("profileScreen.visibility.Friends")}</option>
          <option value="Invite-only">{t("profileScreen.visibility.InviteOnly")}</option>
          <option value="Private">{t("profileScreen.visibility.Private")}</option>
        </select>
      </Field>
      <div className={styles.fullField}>
        <Toggle label={t("profileScreen.privacy.friendDiscovery")} desc={t("profileScreen.privacy.friendDiscoveryDesc")} checked={draft.friendDiscovery} onChange={(value) => setDraft({ ...draft, friendDiscovery: value })} />
        <Toggle label={t("profileScreen.privacy.analytics")} desc={t("profileScreen.privacy.analyticsDesc")} checked={draft.analytics} onChange={(value) => setDraft({ ...draft, analytics: value })} />
      </div>
      <button type="submit" className={styles.primaryBtn}><Save size={18} />{t("profileScreen.privacy.savePrivacy")}</button>
      <button type="button" className={styles.secondaryBtn} onClick={downloadExport}><Download size={18} />{t("profileScreen.privacy.exportData")}</button>
    </form>
  );
}

function SupportSection({ setStatus }: { setStatus: (message: string) => void }) {
  const { t, i18n } = useTranslation();
  const { supportTickets, submitSupportTicket } = useProfileStore();
  const [type, setType] = useState("Bug report");
  const [message, setMessage] = useState("");
  const faqs = useMemo(() => (["createTrip", "inviteFriends", "invoices"] as const).map((item) => ({
    id: `profile-support-${item}`,
    page: "profile-support",
    category: "Support",
    question: t(`profileScreen.support.faqItems.${item}.question`),
    answer: t(`profileScreen.support.faqItems.${item}.answer`),
  })), [t]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (message.trim().length < 8) return setStatus(t("profileScreen.status.supportMinChars"));
    submitSupportTicket(type, message.trim());
    setMessage("");
    setStatus(t("profileScreen.status.supportCreated"));
  }

  return (
    <div className={styles.supportStack}>
      <div className={styles.supportGrid}>
        <section className={cn(styles.card, styles.supportCard)}>
          <div className={styles.supportCardHeader}>
            <span className={styles.supportIcon}><HelpCircle size={20} /></span>
            <div><h2>{t("profileScreen.support.faq")}</h2><p>{t("profileScreen.support.fastAnswers")}</p></div>
          </div>
          <div className={styles.faqList}>
            {faqs.map((item) => (
              <details key={item.id} className={styles.faqItem}>
                <summary><span>{item.question}</span><ChevronDown size={18} /></summary>
                <p>{item.answer}</p>
              </details>
            ))}
          </div>
        </section>
        <form className={cn(styles.formGrid, styles.supportForm)} onSubmit={submit}>
          <div className={styles.supportCardHeader}>
            <span className={styles.supportIcon}><Send size={19} /></span>
            <div><h2>{t("profileScreen.support.sendRequest")}</h2></div>
          </div>
          <Field label={t("profileScreen.support.requestType")}><select value={type} onChange={(event) => setType(event.target.value)}>
            <option value="Bug report">{t("profileScreen.support.types.bug")}</option>
            <option value="Contact support">{t("profileScreen.support.types.support")}</option>
            <option value="Feedback">{t("profileScreen.support.types.feedback")}</option>
          </select></Field>
          <Field label={t("profileScreen.support.message")}><textarea value={message} onChange={(event) => setMessage(event.target.value)} /></Field>
          <button type="submit" className={cn(styles.primaryBtn, styles.supportSubmit)}><Send size={17} />{t("profileScreen.support.sendRequest")}</button>
        </form>
      </div>
      <section className={cn(styles.card, styles.ticketCard)}>
        <div className={styles.supportCardHeader}>
          <span className={styles.supportIcon}><Ticket size={20} /></span>
          <div><h2>{t("profileScreen.support.recentRequests")}</h2><p>{supportTickets.length}</p></div>
        </div>
        {supportTickets.length ? <div className={styles.ticketList}>{supportTickets.map((ticket) => (
          <div key={ticket.id} className={styles.ticketItem}>
            <span>{t(`profileScreen.support.typeValues.${ticket.type}`)}</span>
            <strong>{t(`profileScreen.ticketStatus.${ticket.status}`)}</strong>
            <small>{new Date(ticket.createdAt).toLocaleDateString(i18n.language)}</small>
          </div>
        ))}</div> : <p className={styles.supportEmpty}>{t("profileScreen.support.noTickets")}</p>}
      </section>
    </div>
  );
}

function DangerSection({ setStatus }: { setStatus: (message: string) => void }) {
  const { t } = useTranslation();
  const pathname = usePathname();
  const router = useRouter();
  const locale = getLocaleFromPath(pathname ?? "") ?? DEFAULT_LOCALE;
  const { exportRemoteProfile, markDeleted } = useProfileStore();
  const logout = useAuthStore((state) => state.logout);
  const [confirm, setConfirm] = useState("");
  const [deleting, setDeleting] = useState(false);
  const deleteToken = t("profileScreen.danger.deleteToken");

  async function exportBeforeDelete() {
    const blob = new Blob([await exportRemoteProfile()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "beltrip-before-delete.json";
    link.click();
    URL.revokeObjectURL(url);
    setStatus(t("profileScreen.status.dataExported"));
  }

  async function deleteAccount() {
    if (confirm !== deleteToken) return setStatus(t("profileScreen.status.typeDeleteFirst", { token: deleteToken }));
    setDeleting(true);
    try {
      await api.delete("/auth/me");
      markDeleted();
      await logout();
      router.replace(withLocale("/", locale));
    } catch (error) {
      setStatus(error instanceof ApiError ? error.message : t("profileScreen.status.deleteFailed"));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className={styles.stack}>
      <section className={styles.dangerCard}>
        <div><h2>{t("profileScreen.danger.exportFirst")}</h2><p>{t("profileScreen.danger.exportFirstDesc")}</p></div>
        <button type="button" className={styles.secondaryBtn} onClick={exportBeforeDelete}><Download size={18} />{t("profileScreen.danger.exportData")}</button>
      </section>
      <section className={styles.dangerCard}>
        <div><h2>{t("profileScreen.danger.logoutAllDevices")}</h2><p>{t("profileScreen.danger.logoutAllDevicesDesc")}</p></div>
        <button type="button" className={styles.secondaryBtn} onClick={async () => { await logout(); setStatus(t("profileScreen.status.loggedOut")); }}><LogOut size={18} />{t("profileScreen.danger.logout")}</button>
      </section>
      <section className={styles.dangerCard}>
        <div><h2>{t("profileScreen.danger.deleteAccount")}</h2><p>{t("profileScreen.danger.deleteAccountDesc", { token: deleteToken })}</p></div>
        <input value={confirm} onChange={(event) => setConfirm(event.target.value)} placeholder={deleteToken} />
        <button type="button" className={styles.dangerBtn} onClick={() => void deleteAccount()} disabled={deleting}><Trash2 size={18} />{deleting ? t("common.loading") : t("profileScreen.danger.deleteLocal")}</button>
      </section>
    </div>
  );
}

function sectionTitle(section: ProfileSection, t: TFunction) {
  return t(SECTION_LABELS[section] ?? "profileScreen.profile");
}

export function ProfileScreen({ section = "overview" }: { section?: ProfileSection }) {
  const router = useRouter();
  const pathname = usePathname();
  const { t } = useTranslation();
  const locale = getLocaleFromPath(pathname ?? "") ?? DEFAULT_LOCALE;
  const user = useAuthStore((state) => state.user);
  const uploadAvatarFile = useAuthStore((state) => state.uploadAvatar);
  const { profile, loadRemoteProfile } = useProfileStore();
  const [status, setStatus] = useState("");
  const displayProfile = {
    ...profile,
    name: profile.name || user?.name || t("profileScreen.traveler"),
    email: profile.email || user?.email || "",
    avatar: profile.avatar || user?.avatar || "",
  };

  useEffect(() => {
    void loadRemoteProfile();
  }, [loadRemoteProfile]);

  const body = useMemo(() => {
    switch (section) {
      case "edit": return <EditProfileSection setStatus={setStatus} />;
      case "security": return <SecuritySection setStatus={setStatus} />;
      case "billing": return <BillingSection setStatus={setStatus} />;
      case "notifications": return <NotificationsSection setStatus={setStatus} />;
      case "privacy": return <PrivacySection setStatus={setStatus} />;
      case "support": return <SupportSection setStatus={setStatus} />;
      case "danger": return <DangerSection setStatus={setStatus} />;
      default: return <OverviewSection />;
    }
  }, [section]);

  async function uploadAvatar(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setStatus("");
    try {
      const avatar = await uploadAvatarFile(file);
      useProfileStore.setState((state) => ({
        profile: { ...state.profile, avatar },
        deletedAt: null,
      }));
      setStatus(t("profileScreen.status.avatarUpdated"));
    } catch (error) {
      setStatus(error instanceof Error ? error.message : t("profile.avatarUploadError"));
    } finally {
      event.target.value = "";
    }
  }

  return (
    <main className={styles.page}>
      <header className={styles.mobileTop}>
        <button type="button" className={styles.mobileBrand} onClick={() => router.push(withLocale("/dashboard/trips", locale))} aria-label="BELTRIP">
          <img src="/beltrip-logo.webp" alt="BELTRIP" className={styles.mobileBrandLogo} />
        </button>
        <i
          className={displayProfile.avatar ? undefined : styles.avatarFallback}
          style={displayProfile.avatar ? { backgroundImage: `url("${displayProfile.avatar}")` } : undefined}
        >
          {!displayProfile.avatar && initials(displayProfile.name, t("profileScreen.initialsFallback"))}
        </i>
      </header>
      <section className={styles.canvas}>
        <header className={styles.desktopTop}>
          <button type="button" className={styles.desktopBrand} onClick={() => router.push(withLocale("/dashboard/trips", locale))} aria-label="BELTRIP">
            <img src="/beltrip-logo.webp" alt="BELTRIP" className={styles.desktopBrandLogo} />
          </button>
          <button type="button" className={styles.backDashboard} onClick={() => router.push(withLocale("/dashboard/trips", locale))}>
            {t("profileScreen.backToDashboard")}
          </button>
        </header>
        <ProfileHeader profile={displayProfile} onAvatar={uploadAvatar} />
        <div className={styles.contentGrid}>
          <SectionNav active={section} />
          <div className={styles.content}>
            <div className={styles.pageTitle}>
              <h2>{sectionTitle(section, t)}</h2>
              {status && <p role="status">{status}</p>}
            </div>
            {body}
          </div>
        </div>
      </section>
      <nav className={styles.mobileBottom}>
        {SECTION_ROUTES.map((item) => (
            <button
              key={item.id}
              type="button"
              className={section === item.id ? styles.active : undefined}
              onClick={() => router.push(withLocale(item.path, locale))}
            >
              {item.icon}<span>{t(item.shortLabelKey)}</span>
            </button>
        ))}
      </nav>
    </main>
  );
}
