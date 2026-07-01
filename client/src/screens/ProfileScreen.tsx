"use client";

import {
  Bell,
  CalendarDays,
  Camera,
  CheckCircle2,
  ChevronRight,
  CreditCard,
  Copy,
  Download,
  HelpCircle,
  KeyRound,
  LogOut,
  Mail,
  MapPin,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Shield,
  SlidersHorizontal,
  Trash2,
  X,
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
  type TravelPreferences,
  useProfileStore,
} from "@/store/profileStore";
import { useSubscriptionStore } from "@/store/subscriptionStore";
import { useTripsStore } from "@/store/tripsStore";
import { type FriendModel, useFriendsStore } from "@/store/friendsStore";
import { getListedTrips } from "@/lib/tripList";
import { SubscriptionTier, TIER_FEATURES } from "@/types/subscription";
import { subscriptionTierBenefits, subscriptionTierName } from "@/lib/subscriptionI18n";
import { DEFAULT_LOCALE, getLocaleFromPath, withLocale } from "@/i18n/locales";
import { cn } from "@/lib/utils";
import { Avatar } from "@/components/ui";
import { ThemeToggle } from "@/components/ui/ThemeSwitcher";
import styles from "./ProfileScreen.module.scss";

type ProfileNavItem = { id: ProfileSection; labelKey: string; shortLabelKey: string; icon: React.ReactNode; path: string };

const SECTION_ROUTES: ProfileNavItem[] = [
  { id: "overview", labelKey: "profileScreen.nav.overview", shortLabelKey: "profileScreen.navShort.overview", icon: <UserRound size={18} />, path: "/dashboard/profile" },
  { id: "preferences", labelKey: "profileScreen.nav.preferences", shortLabelKey: "profileScreen.navShort.preferences", icon: <SlidersHorizontal size={18} />, path: "/dashboard/profile/preferences" },
  { id: "security", labelKey: "profileScreen.nav.security", shortLabelKey: "profileScreen.navShort.security", icon: <KeyRound size={18} />, path: "/dashboard/profile/security" },
  { id: "billing", labelKey: "profileScreen.nav.billing", shortLabelKey: "profileScreen.navShort.billing", icon: <WalletCards size={18} />, path: "/dashboard/profile/billing" },
  { id: "notifications", labelKey: "profileScreen.nav.notifications", shortLabelKey: "profileScreen.navShort.notifications", icon: <Bell size={18} />, path: "/dashboard/profile/notifications" },
  { id: "privacy", labelKey: "profileScreen.nav.privacy", shortLabelKey: "profileScreen.navShort.privacy", icon: <Shield size={18} />, path: "/dashboard/profile/privacy" },
  { id: "support", labelKey: "profileScreen.nav.support", shortLabelKey: "profileScreen.navShort.support", icon: <HelpCircle size={18} />, path: "/dashboard/profile/support" },
  { id: "danger", labelKey: "profileScreen.nav.danger", shortLabelKey: "profileScreen.navShort.danger", icon: <Trash2 size={18} />, path: "/dashboard/profile/danger" },
];

const TRIP_COVER_IMAGES = [
  "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=900&q=85",
  "https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=900&q=85",
  "https://images.unsplash.com/photo-1500534314209-a25ddb2bd429?auto=format&fit=crop&w=900&q=85",
];

function tripCoverImage(index: number) {
  return TRIP_COVER_IMAGES[index % TRIP_COVER_IMAGES.length];
}

function formatTripRange(startDate: string | undefined, endDate: string | undefined, locale: string, emptyLabel: string) {
  if (!startDate && !endDate) return emptyLabel;
  const fmt = (value: string) =>
    new Date(value).toLocaleDateString(locale, { month: "short", day: "numeric", year: "numeric" });
  if (startDate && endDate) return `${fmt(startDate)} - ${fmt(endDate)}`;
  return fmt(startDate ?? endDate!);
}

const achievements: string[] = [];

function readFileAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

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

function ProfileAddFriendModal({
  onClose,
  onAdd,
  onCreateInviteLink,
  inviterName,
}: {
  onClose: () => void;
  onAdd: (friend: FriendModel) => void;
  onCreateInviteLink: () => Promise<string>;
  inviterName: string;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [inviteLink, setInviteLink] = useState("");
  const [copyStatus, setCopyStatus] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const friendEmail = email.trim();
    const displayName = name.trim() || friendEmail.split("@")[0] || t("profileScreen.friend.fallbackName");
    onAdd({
      id: `friend-${Date.now()}`,
      name: displayName,
      email: friendEmail,
      note: t("profileScreen.friend.invitePending"),
      shared: 0,
      avatar: initials(displayName, t("profileScreen.friend.initialsFallback")) || t("profileScreen.friend.initialsFallback"),
      away: true,
    });
    onClose();
  }

  async function copyInviteLink() {
    const link = inviteLink || await onCreateInviteLink();
    setInviteLink(link);
    try {
      await navigator.clipboard.writeText(link);
      setCopyStatus(t("profileScreen.friend.linkCopied"));
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = link;
      textarea.setAttribute("readonly", "true");
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
      setCopyStatus(t("profileScreen.friend.linkCopied"));
    }
  }

  return (
    <div className={styles.modalBackdrop} role="presentation" onMouseDown={onClose}>
      <form className={styles.friendModal} onSubmit={submit} onMouseDown={(event) => event.stopPropagation()}>
        <div className={styles.friendModalHeader}>
          <div>
            <span>{t("profileScreen.friend.addFriend")}</span>
            <h2>{t("profileScreen.friend.travelBuddy")}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label={t("common.close")}>
            <X size={18} />
          </button>
        </div>

        <div className={styles.inviteLinkBox}>
          <strong>{t("profileScreen.friend.inviteLink")}</strong>
          <p>{t("profileScreen.friend.inviteLinkDesc", { name: inviterName })}</p>
          <button type="button" className={styles.secondaryBtn} onClick={copyInviteLink}>
            <Copy size={16} /> {t("profileScreen.friend.copyInviteLink")}
          </button>
          {inviteLink && <code>{inviteLink}</code>}
          {copyStatus && <small role="status">{copyStatus}</small>}
        </div>

        <Field label={t("profileScreen.fields.name")}>
          <input value={name} onChange={(event) => setName(event.target.value)} placeholder={t("profileScreen.friend.namePlaceholder")} />
        </Field>
        <Field label={t("profileScreen.fields.email")}>
          <input required type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder={t("profileScreen.friend.emailPlaceholder")} />
        </Field>

        <button type="submit" className={styles.primaryBtn}>
          <Mail size={18} /> {t("profileScreen.friend.sendInvite")}
        </button>
      </form>
    </div>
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
  onCover,
}: {
  profile: ProfileData;
  onAvatar: (event: ChangeEvent<HTMLInputElement>) => void;
  onCover: (event: ChangeEvent<HTMLInputElement>) => void;
}) {
  const { t } = useTranslation();
  const avatarStyle = profile.avatar ? { backgroundImage: `url("${profile.avatar}")` } : undefined;
  const coverStyle = profile.cover
    ? { backgroundImage: `linear-gradient(0deg, rgba(29,18,27,.45), rgba(29,18,27,.08)), url("${profile.cover}")` }
    : undefined;

  return (
    <section className={styles.profileHero}>
      <div className={styles.cover} style={coverStyle}>
        <label className={styles.coverUpload}>
          <Camera size={18} />
          <span>{t("profileScreen.changeCover")}</span>
          <input type="file" accept="image/*" onChange={onCover} />
        </label>
      </div>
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

function OverviewSection({ setStatus }: { setStatus: (message: string) => void }) {
  const router = useRouter();
  const pathname = usePathname();
  const { t, i18n } = useTranslation();
  const locale = getLocaleFromPath(pathname ?? "") ?? DEFAULT_LOCALE;
  const { profile } = useProfileStore();
  const trips = useTripsStore((state) => state.trips);
  const fetchTrips = useTripsStore((state) => state.fetchTrips);
  const friends = useFriendsStore((state) => state.friends);
  const addFriend = useFriendsStore((state) => state.addFriend);
  const createInviteLink = useFriendsStore((state) => state.createInviteLink);
  const loadRemoteFriends = useFriendsStore((state) => state.loadRemoteFriends);
  const [friendModalOpen, setFriendModalOpen] = useState(false);
  const [editingProfile, setEditingProfile] = useState(false);
  const listedTrips = useMemo(() => getListedTrips(trips ?? []), [trips]);
  const safeTrips = listedTrips;

  useEffect(() => {
    void fetchTrips();
    void loadRemoteFriends();
  }, [fetchTrips, loadRemoteFriends]);

  const recentTrips = useMemo(() => {
    return safeTrips.slice(0, 3).map((trip, index) => ({
      id: trip.id,
      title: trip.name || t("profileScreen.untitledTrip"),
      date: formatTripRange(trip.startDate, trip.endDate, i18n.language, t("profileScreen.datesTbd")),
      image: tripCoverImage(index),
    }));
  }, [i18n.language, safeTrips, t]);

  return (
    <div className={styles.stack}>
      <div className={styles.statsGrid}>
        {[
          [String(safeTrips.length), t("profileScreen.stats.trips")],
          ["0", t("profileScreen.stats.countries")],
          ["0", t("profileScreen.stats.places")],
          [String(achievements.length), t("profileScreen.stats.badges")],
        ].map(([value, label]) => (
          <article key={label} className={styles.statCard}>
            <strong>{value}</strong>
            <span>{label}</span>
          </article>
        ))}
      </div>
      <section className={styles.card}>
        <div className={styles.cardHeader}>
          <h2>{t("profileScreen.aboutTraveler")}</h2>
          <button type="button" className={styles.headerActionBtn} onClick={() => setEditingProfile((value) => !value)}>
            <Pencil size={16} /> {t("profileScreen.quickEdit")}
          </button>
        </div>
        {editingProfile ? (
          <EditProfileSection setStatus={setStatus} embedded onDone={() => setEditingProfile(false)} />
        ) : (
          <>
            <p className={styles.bodyText}>{profile.bio || t("profileScreen.bioEmpty")}</p>
            <div className={styles.infoGrid}>
              <span><small>{t("profileScreen.fields.language")}</small><strong>{profile.language || t("profileScreen.notSet")}</strong></span>
              <span><small>{t("profileScreen.fields.timezone")}</small><strong>{profile.timezone || t("profileScreen.notSet")}</strong></span>
              <span><small>{t("profileScreen.fields.homeCity")}</small><strong>{profile.homeCity || t("profileScreen.notSet")}</strong></span>
              <span><small>{t("profileScreen.fields.email")}</small><strong>{profile.email || t("profileScreen.notSet")}</strong></span>
            </div>
          </>
        )}
      </section>
      <section className={styles.card}>
        <div className={styles.cardHeader}>
          <h2>{t("profileScreen.recentTrips")}</h2>
          <button type="button" onClick={() => router.push(withLocale("/dashboard/trips", locale))}>{t("profileScreen.viewAll")}</button>
        </div>
        <div className={styles.tripStrip}>
          {recentTrips.length ? recentTrips.map((trip) => (
            <article key={trip.id} className={styles.smallTrip}>
              <div style={{ backgroundImage: `url("${trip.image}")` }} />
              <h3>{trip.title}</h3>
              <p><CalendarDays size={15} />{trip.date}</p>
            </article>
          )) : (
            <div className={styles.emptyState}>
              <CalendarDays size={42} />
              <strong>{t("profileScreen.noTripsTitle")}</strong>
              <span>{t("profileScreen.noTripsText")}</span>
            </div>
          )}
        </div>
      </section>
      <section className={styles.card}>
        <div className={styles.cardHeader}>
          <h2>{t("profileScreen.friends")}</h2>
          <span>{friends.length}</span>
        </div>
        {friends.length ? (
          <div className={styles.friendGrid}>
            {friends.slice(0, 6).map((friend) => (
              <article key={friend.id} className={styles.friendCard}>
                <Avatar src={friend.avatar} name={friend.name} size="md" />
                <span>
                  <strong>{friend.name}</strong>
                  <small>{friend.email}</small>
                </span>
              </article>
            ))}
          </div>
        ) : (
          <div className={styles.emptyState}>
            <strong>{t("profileScreen.noFriendsTitle")}</strong>
            <span>{t("profileScreen.noFriendsText")}</span>
            <button type="button" className={styles.emptyActionBtn} onClick={() => setFriendModalOpen(true)}>
              <Plus size={16} /> {t("profileScreen.friend.addFriend")}
            </button>
          </div>
        )}
      </section>
      {friendModalOpen && (
        <ProfileAddFriendModal
          inviterName={profile.name || t("profileScreen.traveler")}
          onClose={() => setFriendModalOpen(false)}
          onAdd={addFriend}
          onCreateInviteLink={async () => {
            const invite = await createInviteLink(window.location.origin, {
              name: profile.name || t("profileScreen.traveler"),
              email: profile.email || "",
              avatar: profile.avatar || initials(profile.name, t("profileScreen.initialsFallback")),
            });
            return invite.url;
          }}
        />
      )}
      <section className={styles.card}>
        <div className={styles.cardHeader}>
          <h2>{t("profileScreen.achievements")}</h2>
          <span>{t("profileScreen.unlockedCount", { count: achievements.length })}</span>
        </div>
        {achievements.length ? (
          <div className={styles.badgeGrid}>
            {achievements.map((badge) => <span key={badge}>{badge}</span>)}
          </div>
        ) : (
          <div className={styles.emptyState}>
            <strong>{t("profileScreen.noBadgesTitle")}</strong>
            <span>{t("profileScreen.noBadgesText")}</span>
          </div>
        )}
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
  const { profile, updateProfile } = useProfileStore();
  const [draft, setDraft] = useState(profile);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft.name.trim()) return setStatus(t("profileScreen.status.nameRequired"));
    if (!/^\S+@\S+\.\S+$/.test(draft.email)) return setStatus(t("profileScreen.status.validEmailRequired"));
    updateProfile(draft);
    useAuthStore.setState((state) => ({
      user: state.user ? { ...state.user, name: draft.name, email: draft.email, avatar: draft.avatar } : state.user,
    }));
    setStatus(t("profileScreen.status.profileSaved"));
    onDone?.();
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
      <Field label={t("profileScreen.fields.language")}><input value={draft.language} onChange={(event) => setDraft({ ...draft, language: event.target.value })} /></Field>
      <Field label={t("profileScreen.fields.timezone")}><input value={draft.timezone} onChange={(event) => setDraft({ ...draft, timezone: event.target.value })} /></Field>
      <Field label={t("profileScreen.fields.bio")}><textarea value={draft.bio} onChange={(event) => setDraft({ ...draft, bio: event.target.value })} /></Field>
      <div className={styles.formActions}>
        <button type="submit" className={styles.primaryBtn}><Save size={18} />{t("profileScreen.saveProfile")}</button>
        <button type="button" className={styles.secondaryBtn} onClick={cancel}><RotateCcw size={18} />{t("profileScreen.cancelChanges")}</button>
      </div>
    </form>
  );
}

function PreferencesSection({ setStatus }: { setStatus: (message: string) => void }) {
  const { t } = useTranslation();
  const { preferences, updatePreferences } = useProfileStore();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({
    ...preferences,
    transport: Array.isArray(preferences.transport) ? preferences.transport : [],
  });

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    updatePreferences(draft);
    setEditing(false);
    setStatus(t("profileScreen.status.preferencesSaved"));
  }

  function cancel() {
    setDraft({
      ...preferences,
      transport: Array.isArray(preferences.transport) ? preferences.transport : [],
    });
    setEditing(false);
    setStatus("");
  }

  function toggleTransport(value: string) {
    setDraft((current) => ({
      ...current,
      transport: current.transport.includes(value)
        ? current.transport.filter((item) => item !== value)
        : [...current.transport, value],
    }));
  }

  if (!editing) {
    const transport = preferences.transport?.length
      ? preferences.transport.map((item) => t(`profileScreen.transport.${item}`)).join(", ")
      : t("profileScreen.notSet");
    return (
      <section className={styles.card}>
        <div className={styles.cardHeader}>
          <h2>{t("profileScreen.travelPreferences")}</h2>
          <button type="button" className={styles.headerActionBtn} onClick={() => setEditing(true)}>
            <Pencil size={16} /> {t("profileScreen.quickEdit")}
          </button>
        </div>
        <div className={styles.preferenceGrid}>
          <article><small>{t("profileScreen.preferences.food")}</small><strong>{preferences.food || t("profileScreen.notSet")}</strong><p>{t("profileScreen.preferences.foodDesc")}</p></article>
          <article><small>{t("profileScreen.preferences.activityLevel")}</small><strong>{t(`profileScreen.activity.${preferences.activityLevel}`)}</strong><p>{t("profileScreen.preferences.activityDesc")}</p></article>
          <article><small>{t("profileScreen.preferences.pace")}</small><strong>{t(`profileScreen.pace.${preferences.pace}`)}</strong><p>{t("profileScreen.preferences.paceDesc")}</p></article>
          <article><small>{t("profileScreen.preferences.budgetStyle")}</small><strong>{t(`profileScreen.budgetStyle.${preferences.budgetStyle}`)}</strong><p>{t("profileScreen.preferences.budgetDesc")}</p></article>
          <article><small>{t("profileScreen.preferences.transport")}</small><strong>{transport}</strong><p>{t("profileScreen.preferences.transportDesc")}</p></article>
          <article><small>{t("profileScreen.preferences.accessibility")}</small><strong>{preferences.accessibility || t("profileScreen.notSet")}</strong><p>{t("profileScreen.preferences.accessibilityDesc")}</p></article>
          <article className={styles.widePreference}><small>{t("profileScreen.preferences.packingNotes")}</small><strong>{preferences.packingNotes || t("profileScreen.notSet")}</strong><p>{t("profileScreen.preferences.packingDesc")}</p></article>
        </div>
      </section>
    );
  }

  return (
    <section className={styles.card}>
      <div className={styles.cardHeader}>
        <h2>{t("profileScreen.travelPreferences")}</h2>
        <span>{t("profileScreen.editing")}</span>
      </div>
      <form className={styles.inlineFormGrid} onSubmit={save}>
      <Field label={t("profileScreen.preferences.food")}><input value={draft.food} onChange={(event) => setDraft({ ...draft, food: event.target.value })} /></Field>
      <Field label={t("profileScreen.preferences.activityLevel")}>
        <select value={draft.activityLevel} onChange={(event) => setDraft({ ...draft, activityLevel: event.target.value as TravelPreferences["activityLevel"] })}>
          <option value="Low">{t("profileScreen.activity.Low")}</option>
          <option value="Medium">{t("profileScreen.activity.Medium")}</option>
          <option value="High">{t("profileScreen.activity.High")}</option>
        </select>
      </Field>
      <Field label={t("profileScreen.preferences.pace")}>
        <select value={draft.pace} onChange={(event) => setDraft({ ...draft, pace: event.target.value as TravelPreferences["pace"] })}>
          <option value="Relaxed">{t("profileScreen.pace.Relaxed")}</option>
          <option value="Balanced">{t("profileScreen.pace.Balanced")}</option>
          <option value="Packed">{t("profileScreen.pace.Packed")}</option>
        </select>
      </Field>
      <Field label={t("profileScreen.preferences.budgetStyle")}>
        <select value={draft.budgetStyle} onChange={(event) => setDraft({ ...draft, budgetStyle: event.target.value as TravelPreferences["budgetStyle"] })}>
          <option value="Saver">{t("profileScreen.budgetStyle.Saver")}</option>
          <option value="Balanced">{t("profileScreen.budgetStyle.Balanced")}</option>
          <option value="Premium">{t("profileScreen.budgetStyle.Premium")}</option>
        </select>
      </Field>
      <div className={styles.fullField}>
        <span className={styles.labelText}>{t("profileScreen.preferences.transport")}</span>
        <div className={styles.chipGrid}>
          {["Train", "Bus", "Walking", "Car", "Flight", "Bike"].map((item) => (
            <button key={item} type="button" className={cn(draft.transport.includes(item) && styles.selectedChip)} onClick={() => toggleTransport(item)}>
              {t(`profileScreen.transport.${item}`)}
            </button>
          ))}
        </div>
      </div>
      <Field label={t("profileScreen.preferences.accessibility")}><textarea value={draft.accessibility} onChange={(event) => setDraft({ ...draft, accessibility: event.target.value })} /></Field>
      <Field label={t("profileScreen.preferences.packingNotes")}><textarea value={draft.packingNotes} onChange={(event) => setDraft({ ...draft, packingNotes: event.target.value })} /></Field>
        <div className={styles.formActions}>
          <button type="submit" className={styles.primaryBtn}><Save size={18} />{t("profileScreen.savePreferences")}</button>
          <button type="button" className={styles.secondaryBtn} onClick={cancel}><RotateCcw size={18} />{t("profileScreen.cancelChanges")}</button>
        </div>
      </form>
    </section>
  );
}

function SecuritySection({ setStatus }: { setStatus: (message: string) => void }) {
  const { t } = useTranslation();
  const { security, updateSecurity, revokeSession } = useProfileStore();
  const logout = useAuthStore((state) => state.logout);
  const sessions = security.sessions ?? [];

  return (
    <div className={styles.stack}>
      <section className={styles.card}>
        <div className={styles.settingRow}>
          <span><strong>{t("profileScreen.security.emailVerification")}</strong><small>{security.emailVerified ? t("profileScreen.security.emailConfirmed") : t("profileScreen.security.emailNotConfirmed")}</small></span>
          <button type="button" className={styles.secondaryBtn} onClick={() => { updateSecurity({ emailVerified: true }); setStatus(t("profileScreen.status.verificationComplete")); }}>
            <CheckCircle2 size={18} />{security.emailVerified ? t("profileScreen.security.verified") : t("profileScreen.security.verify")}
          </button>
        </div>
        <div className={styles.settingRow}>
          <span><strong>{t("profileScreen.security.googleAccount")}</strong><small>{security.googleConnected ? t("profileScreen.security.googleConnected") : t("profileScreen.security.googleReady")}</small></span>
          <button type="button" className={styles.secondaryBtn} onClick={() => { updateSecurity({ googleConnected: !security.googleConnected }); setStatus(security.googleConnected ? t("profileScreen.status.googleDisconnected") : t("profileScreen.status.googleConnected")); }}>
            {security.googleConnected ? t("profileScreen.security.disconnect") : t("profileScreen.security.connect")}
          </button>
        </div>
      </section>
      <section className={styles.card}>
        <div className={styles.cardHeader}><h2>{t("profileScreen.security.activeSessions")}</h2><button type="button" onClick={() => { updateSecurity({ sessions: sessions.filter((session) => session.current) }); setStatus(t("profileScreen.status.otherSessionsRemoved")); }}>{t("profileScreen.security.logoutAllOthers")}</button></div>
        <div className={styles.sessionList}>
          {sessions.map((session) => (
            <article key={session.id}>
              <span>
                <strong>{session.device === "Current browser" ? t("profileScreen.security.currentBrowser") : session.device}</strong>
                <small>
                  {session.location === "Unknown" ? t("profileScreen.security.unknownLocation") : session.location} ·{" "}
                  {session.lastSeen === "Now" ? t("profileScreen.security.now") : session.lastSeen}
                </small>
              </span>
              {!session.current && <button type="button" onClick={() => revokeSession(session.id)}>{t("profileScreen.security.revoke")}</button>}
            </article>
          ))}
        </div>
      </section>
      <button type="button" className={styles.secondaryBtn} onClick={() => { logout(); setStatus(t("profileScreen.status.loggedOut")); }}><LogOut size={18} />{t("profileScreen.security.logoutCurrent")}</button>
    </div>
  );
}

function normalizeBillingTier(tier: unknown): SubscriptionTier {
  if (typeof tier === "string") {
    const normalized = tier.toUpperCase();
    if (normalized in SubscriptionTier) return normalized as SubscriptionTier;
  }
  return SubscriptionTier.FREE;
}

function BillingSection({ setStatus }: { setStatus: (message: string) => void }) {
  const { t } = useTranslation();
  const { billing, updateBilling } = useProfileStore();
  const setTier = useSubscriptionStore((state) => state.setTier);
  const billingTier = normalizeBillingTier(billing.tier);
  const tierInfo = TIER_FEATURES[billingTier];

  function chooseTier(tier: SubscriptionTier) {
    updateBilling({ tier });
    setTier(tier);
    setStatus(t("profileScreen.status.planSelected", { plan: subscriptionTierName(t, tier) }));
  }

  return (
    <div className={styles.billingGrid}>
      <section className={styles.card}>
        <span className={styles.kicker}>{t("profileScreen.billing.currentPlan")}</span>
        <h2>{subscriptionTierName(t, billingTier)}</h2>
        <p className={styles.price}>{tierInfo.price} € <small>{t("subscription.perMonth")}</small></p>
        <div className={styles.featureList}>{subscriptionTierBenefits(t, billingTier).map((feature) => <span key={feature}><CheckCircle2 size={15} />{feature}</span>)}</div>
      </section>
      <section className={styles.card}>
        <div className={styles.cardHeader}><h2>{t("profileScreen.billing.upgrade")}</h2><span>{t("profileScreen.billing.pickPlan")}</span></div>
        <div className={styles.planGrid}>
          {Object.values(SubscriptionTier).map((tier) => (
            <button key={tier} type="button" className={cn(styles.planChoice, billingTier === tier && styles.planActive)} onClick={() => chooseTier(tier)}>
              <strong>{subscriptionTierName(t, tier)}</strong>
              <span>{TIER_FEATURES[tier].price} €</span>
            </button>
          ))}
        </div>
      </section>
      <section className={styles.card}>
        <div className={styles.cardHeader}><h2>{t("profileScreen.billing.paymentMethod")}</h2><CreditCard size={20} /></div>
        <Field label={t("profileScreen.billing.cardLabel")}>
          <input placeholder={t("profileScreen.billing.cardPlaceholder")} value={billing.paymentMethod} onChange={(event) => updateBilling({ paymentMethod: event.target.value })} />
        </Field>
      </section>
      <section className={styles.card}>
        <div className={styles.cardHeader}><h2>{t("profileScreen.billing.invoices")}</h2><Download size={20} /></div>
        {billing.invoices.length ? billing.invoices.map((invoice) => (
          <div key={invoice.id} className={styles.invoiceRow}><span>{invoice.date}</span><strong>{invoice.amount}</strong><small>{t(`profileScreen.invoiceStatus.${invoice.status}`)}</small></div>
        )) : (
          <div className={styles.emptyState}>
            <WalletCards size={42} />
            <strong>{t("profileScreen.billing.noInvoicesTitle")}</strong>
            <span>{t("profileScreen.billing.noInvoicesText")}</span>
          </div>
        )}
      </section>
    </div>
  );
}

function NotificationsSection({ setStatus }: { setStatus: (message: string) => void }) {
  const { t } = useTranslation();
  const { notifications, updateNotifications } = useProfileStore();
  const set = (key: keyof typeof notifications, value: boolean) => {
    updateNotifications({ [key]: value });
    setStatus(t("profileScreen.status.notificationsSaved"));
  };

  return (
    <section className={styles.card}>
      <Toggle label={t("profileScreen.notifications.email")} desc={t("profileScreen.notifications.emailDesc")} checked={notifications.email} onChange={(value) => set("email", value)} />
      <Toggle label={t("profileScreen.notifications.push")} desc={t("profileScreen.notifications.pushDesc")} checked={notifications.push} onChange={(value) => set("push", value)} />
      <Toggle label={t("profileScreen.notifications.tripReminders")} desc={t("profileScreen.notifications.tripRemindersDesc")} checked={notifications.tripReminders} onChange={(value) => set("tripReminders", value)} />
      <Toggle label={t("profileScreen.notifications.friendInvites")} desc={t("profileScreen.notifications.friendInvitesDesc")} checked={notifications.friendInvites} onChange={(value) => set("friendInvites", value)} />
      <Toggle label={t("profileScreen.notifications.alesyaSuggestions")} desc={t("profileScreen.notifications.alesyaSuggestionsDesc")} checked={notifications.alesyaSuggestions} onChange={(value) => set("alesyaSuggestions", value)} />
    </section>
  );
}

function PrivacySection({ setStatus }: { setStatus: (message: string) => void }) {
  const { t } = useTranslation();
  const { privacy, updatePrivacy, exportRemoteProfile } = useProfileStore();
  const [draft, setDraft] = useState(privacy);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    updatePrivacy(draft);
    setStatus(t("profileScreen.status.privacySaved"));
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
  const faqs = ["createTrip", "inviteFriends", "invoices"] as const;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (message.trim().length < 8) return setStatus(t("profileScreen.status.supportMinChars"));
    submitSupportTicket(type, message.trim());
    setMessage("");
    setStatus(t("profileScreen.status.supportCreated"));
  }

  return (
    <div className={styles.stack}>
      <section className={styles.card}>
        <div className={styles.cardHeader}><h2>{t("profileScreen.support.faq")}</h2><span>{t("profileScreen.support.fastAnswers")}</span></div>
        {faqs.map((item) => (
          <details key={item} className={styles.faqItem}>
            <summary>{t(`profileScreen.support.faqItems.${item}.question`)}</summary>
            <p>{t(`profileScreen.support.faqItems.${item}.answer`)}</p>
          </details>
        ))}
      </section>
      <form className={styles.formGrid} onSubmit={submit}>
        <Field label={t("profileScreen.support.requestType")}><select value={type} onChange={(event) => setType(event.target.value)}>
          <option value="Bug report">{t("profileScreen.support.types.bug")}</option>
          <option value="Contact support">{t("profileScreen.support.types.support")}</option>
          <option value="Feedback">{t("profileScreen.support.types.feedback")}</option>
        </select></Field>
        <Field label={t("profileScreen.support.message")}><textarea value={message} onChange={(event) => setMessage(event.target.value)} /></Field>
        <button type="submit" className={styles.primaryBtn}>{t("profileScreen.support.sendRequest")}</button>
      </form>
      <section className={styles.card}>
        <div className={styles.cardHeader}><h2>{t("profileScreen.support.recentRequests")}</h2><span>{supportTickets.length}</span></div>
        {supportTickets.length ? supportTickets.map((ticket) => (
          <div key={ticket.id} className={styles.invoiceRow}><span>{t(`profileScreen.support.typeValues.${ticket.type}`)}</span><strong>{t(`profileScreen.ticketStatus.${ticket.status}`)}</strong><small>{new Date(ticket.createdAt).toLocaleDateString(i18n.language)}</small></div>
        )) : <p className={styles.bodyText}>{t("profileScreen.support.noTickets")}</p>}
      </section>
    </div>
  );
}

function DangerSection({ setStatus }: { setStatus: (message: string) => void }) {
  const { t } = useTranslation();
  const { exportRemoteProfile, markDeleted } = useProfileStore();
  const logout = useAuthStore((state) => state.logout);
  const [confirm, setConfirm] = useState("");
  const deleteToken = t("profileScreen.danger.deleteToken");

  async function exportBeforeDelete() {
    const blob = new Blob([await exportRemoteProfile()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "vandrouka-before-delete.json";
    link.click();
    URL.revokeObjectURL(url);
    setStatus(t("profileScreen.status.dataExported"));
  }

  async function deleteLocalAccount() {
    if (confirm !== deleteToken) return setStatus(t("profileScreen.status.typeDeleteFirst", { token: deleteToken }));
    markDeleted();
    await logout();
    setStatus(t("profileScreen.status.localDeleted"));
  }

  return (
    <div className={styles.stack}>
      <section className={styles.dangerCard}>
        <div><h2>{t("profileScreen.danger.exportFirst")}</h2><p>{t("profileScreen.danger.exportFirstDesc")}</p></div>
        <button type="button" className={styles.secondaryBtn} onClick={exportBeforeDelete}><Download size={18} />{t("profileScreen.danger.exportData")}</button>
      </section>
      <section className={styles.dangerCard}>
        <div><h2>{t("profileScreen.danger.logoutAllDevices")}</h2><p>{t("profileScreen.danger.logoutAllDevicesDesc")}</p></div>
        <button type="button" className={styles.secondaryBtn} onClick={() => { logout(); setStatus(t("profileScreen.status.loggedOut")); }}><LogOut size={18} />{t("profileScreen.danger.logout")}</button>
      </section>
      <section className={styles.dangerCard}>
        <div><h2>{t("profileScreen.danger.deleteAccount")}</h2><p>{t("profileScreen.danger.deleteAccountDesc", { token: deleteToken })}</p></div>
        <input value={confirm} onChange={(event) => setConfirm(event.target.value)} placeholder={deleteToken} />
        <button type="button" className={styles.dangerBtn} onClick={deleteLocalAccount}><Trash2 size={18} />{t("profileScreen.danger.deleteLocal")}</button>
      </section>
    </div>
  );
}

function sectionTitle(section: ProfileSection, t: TFunction) {
  return t(SECTION_ROUTES.find((item) => item.id === section)?.labelKey ?? "profileScreen.profile");
}

export function ProfileScreen({ section = "overview" }: { section?: ProfileSection }) {
  const router = useRouter();
  const pathname = usePathname();
  const { t } = useTranslation();
  const locale = getLocaleFromPath(pathname ?? "") ?? DEFAULT_LOCALE;
  const user = useAuthStore((state) => state.user);
  const { profile, updateProfile, loadRemoteProfile } = useProfileStore();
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
      case "preferences": return <PreferencesSection setStatus={setStatus} />;
      case "security": return <SecuritySection setStatus={setStatus} />;
      case "billing": return <BillingSection setStatus={setStatus} />;
      case "notifications": return <NotificationsSection setStatus={setStatus} />;
      case "privacy": return <PrivacySection setStatus={setStatus} />;
      case "support": return <SupportSection setStatus={setStatus} />;
      case "danger": return <DangerSection setStatus={setStatus} />;
      default: return <OverviewSection setStatus={setStatus} />;
    }
  }, [section]);

  async function uploadAvatar(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const avatar = await readFileAsDataUrl(file);
    updateProfile({ avatar });
    useAuthStore.setState((state) => ({
      user: state.user ? { ...state.user, avatar } : state.user,
    }));
    setStatus(t("profileScreen.status.avatarUpdated"));
  }

  async function uploadCover(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    updateProfile({ cover: await readFileAsDataUrl(file) });
    setStatus(t("profileScreen.status.coverUpdated"));
  }

  return (
    <main className={styles.page}>
      <header className={styles.mobileTop}>
        <button type="button" onClick={() => router.push(withLocale("/dashboard/trips", locale))}>Vandrouka</button>
        <i
          className={displayProfile.avatar ? undefined : styles.avatarFallback}
          style={displayProfile.avatar ? { backgroundImage: `url("${displayProfile.avatar}")` } : undefined}
        >
          {!displayProfile.avatar && initials(displayProfile.name, t("profileScreen.initialsFallback"))}
        </i>
      </header>
      <section className={styles.canvas}>
        <header className={styles.desktopTop}>
          <button type="button" className={styles.desktopBrand} onClick={() => router.push(withLocale("/dashboard/trips", locale))}>
            Vandrouka<span>{t("profileScreen.profileCenter")}</span>
          </button>
          <button type="button" className={styles.backDashboard} onClick={() => router.push(withLocale("/dashboard/trips", locale))}>
            {t("profileScreen.backToDashboard")}
          </button>
        </header>
        <ProfileHeader profile={displayProfile} onAvatar={uploadAvatar} onCover={uploadCover} />
        <div className={styles.contentGrid}>
          <SectionNav active={section} />
          <div className={styles.content}>
            <div className={styles.pageTitle}>
              <span>{t("settings.title")}</span>
              <h2>{sectionTitle(section, t)}</h2>
              {status && <p role="status">{status}</p>}
            </div>
            {body}
          </div>
        </div>
      </section>
      <nav className={styles.mobileBottom}>
        {SECTION_ROUTES.slice(0, 5).map((item) => (
            <button
              key={item.id}
              type="button"
              className={section === item.id ? styles.active : undefined}
              onClick={() => router.push(item.path)}
            >
              {item.icon}<span>{t(item.shortLabelKey)}</span>
            </button>
        ))}
      </nav>
    </main>
  );
}
