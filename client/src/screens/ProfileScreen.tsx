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
  Plus,
  Save,
  Shield,
SlidersHorizontal,
  Trash2,
  X,
  UserRound,
  WalletCards,
} from "lucide-react";
import { type ChangeEvent, type FormEvent, type ReactNode, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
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
import { cn } from "@/lib/utils";
import { Avatar } from "@/components/ui";
import styles from "./ProfileScreen.module.scss";

type ProfileNavItem = { id: ProfileSection; label: string; icon: React.ReactNode; path: string };

const SECTION_ROUTES: ProfileNavItem[] = [
  { id: "overview", label: "Overview", icon: <UserRound size={18} />, path: "/dashboard/profile" },
  { id: "edit", label: "Edit profile", icon: <Camera size={18} />, path: "/dashboard/profile/edit" },
  { id: "preferences", label: "Travel preferences", icon: <SlidersHorizontal size={18} />, path: "/dashboard/profile/preferences" },
  { id: "security", label: "Security", icon: <KeyRound size={18} />, path: "/dashboard/profile/security" },
  { id: "billing", label: "Plan & billing", icon: <WalletCards size={18} />, path: "/dashboard/profile/billing" },
  { id: "notifications", label: "Notifications", icon: <Bell size={18} />, path: "/dashboard/profile/notifications" },
  { id: "privacy", label: "Privacy", icon: <Shield size={18} />, path: "/dashboard/profile/privacy" },
  { id: "support", label: "Help & support", icon: <HelpCircle size={18} />, path: "/dashboard/profile/support" },
  { id: "danger", label: "Danger zone", icon: <Trash2 size={18} />, path: "/dashboard/profile/danger" },
];

const TRIP_COVER_IMAGES = [
  "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=900&q=85",
  "https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=900&q=85",
  "https://images.unsplash.com/photo-1500534314209-a25ddb2bd429?auto=format&fit=crop&w=900&q=85",
];

function tripCoverImage(index: number) {
  return TRIP_COVER_IMAGES[index % TRIP_COVER_IMAGES.length];
}

function formatTripRange(startDate?: string, endDate?: string) {
  if (!startDate && !endDate) return "Dates TBD";
  const fmt = (value: string) =>
    new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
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

function initials(name?: string) {
  return (name || "Traveler")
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
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [inviteLink, setInviteLink] = useState("");
  const [copyStatus, setCopyStatus] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const friendEmail = email.trim();
    const displayName = name.trim() || friendEmail.split("@")[0] || "New Friend";
    onAdd({
      id: `friend-${Date.now()}`,
      name: displayName,
      email: friendEmail,
      note: "Invite pending",
      shared: 0,
      avatar: initials(displayName) || "NF",
      away: true,
    });
    onClose();
  }

  async function copyInviteLink() {
    const link = inviteLink || await onCreateInviteLink();
    setInviteLink(link);
    try {
      await navigator.clipboard.writeText(link);
      setCopyStatus("Invite link copied.");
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
      setCopyStatus("Invite link copied.");
    }
  }

  return (
    <div className={styles.modalBackdrop} role="presentation" onMouseDown={onClose}>
      <form className={styles.friendModal} onSubmit={submit} onMouseDown={(event) => event.stopPropagation()}>
        <div className={styles.friendModalHeader}>
          <div>
            <span>Add friend</span>
            <h2>Travel buddy</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className={styles.inviteLinkBox}>
          <strong>Invite link</strong>
          <p>Copy it and send anywhere. When opened, {inviterName} connects as a travel buddy.</p>
          <button type="button" className={styles.secondaryBtn} onClick={copyInviteLink}>
            <Copy size={16} /> Copy invite link
          </button>
          {inviteLink && <code>{inviteLink}</code>}
          {copyStatus && <small role="status">{copyStatus}</small>}
        </div>

        <Field label="Name">
          <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Mila Rossi" />
        </Field>
        <Field label="Email">
          <input required type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="friend@example.com" />
        </Field>

        <button type="submit" className={styles.primaryBtn}>
          <Mail size={18} /> Send invite
        </button>
      </form>
    </div>
  );
}

function SectionNav({ active }: { active: ProfileSection }) {
  const router = useRouter();

  return (
    <nav className={styles.sectionNav} aria-label="Profile sections">
      {SECTION_ROUTES.map((item) => (
        <button
          key={item.id}
          type="button"
          className={cn(styles.sectionNavItem, active === item.id && styles.active)}
          onClick={() => router.push(item.path)}
        >
          {item.icon}
          <span>{item.label}</span>
          <ChevronRight size={16} />
        </button>
      ))}
    </nav>
  );
}

function ProfileHeader({
  profile,
  active,
  onAvatar,
  onCover,
}: {
  profile: ProfileData;
  active: ProfileSection;
  onAvatar: (event: ChangeEvent<HTMLInputElement>) => void;
  onCover: (event: ChangeEvent<HTMLInputElement>) => void;
}) {
  const router = useRouter();
  const avatarStyle = profile.avatar ? { backgroundImage: `url("${profile.avatar}")` } : undefined;
  const coverStyle = profile.cover
    ? { backgroundImage: `linear-gradient(0deg, rgba(29,18,27,.45), rgba(29,18,27,.08)), url("${profile.cover}")` }
    : undefined;

  return (
    <section className={styles.profileHero}>
      <div className={styles.cover} style={coverStyle}>
        <label className={styles.coverUpload}>
          <Camera size={18} />
          <span>Change cover</span>
          <input type="file" accept="image/*" onChange={onCover} />
        </label>
      </div>
      <div className={styles.heroBody}>
        <label className={styles.avatarUpload}>
          <i className={profile.avatar ? undefined : styles.avatarFallback} style={avatarStyle} aria-label={`${profile.name || "Traveler"} avatar`}>
            {!profile.avatar && initials(profile.name)}
          </i>
          <span><Camera size={18} /></span>
          <input type="file" accept="image/*" onChange={onAvatar} />
        </label>
        <div className={styles.heroText}>
          <h1>{profile.name || "Traveler"}</h1>
          <p><Mail size={17} />{profile.email || "Email not set"}</p>
          <p><MapPin size={17} />{profile.homeCity || "Home city not set"}</p>
        </div>
        {active !== "edit" && (
          <button type="button" className={styles.primaryBtn} onClick={() => router.push("/dashboard/profile/edit")}>
            Quick edit
          </button>
        )}
      </div>
    </section>
  );
}

function OverviewSection() {
  const router = useRouter();
  const { profile } = useProfileStore();
  const trips = useTripsStore((state) => state.trips);
  const fetchTrips = useTripsStore((state) => state.fetchTrips);
  const friends = useFriendsStore((state) => state.friends);
  const addFriend = useFriendsStore((state) => state.addFriend);
  const createInviteLink = useFriendsStore((state) => state.createInviteLink);
  const loadRemoteFriends = useFriendsStore((state) => state.loadRemoteFriends);
  const [friendModalOpen, setFriendModalOpen] = useState(false);
  const listedTrips = useMemo(() => getListedTrips(trips ?? []), [trips]);
  const safeTrips = listedTrips;

  useEffect(() => {
    void fetchTrips();
    void loadRemoteFriends();
  }, [fetchTrips, loadRemoteFriends]);

  const recentTrips = useMemo(() => {
    return safeTrips.slice(0, 3).map((trip, index) => ({
      id: trip.id,
      title: trip.name || "Untitled Trip",
      date: formatTripRange(trip.startDate, trip.endDate),
      image: tripCoverImage(index),
    }));
  }, [safeTrips]);

  return (
    <div className={styles.stack}>
      <div className={styles.statsGrid}>
        {[
          [String(safeTrips.length), "Trips"],
          ["0", "Countries"],
          ["0", "Places"],
          [String(achievements.length), "Badges"],
        ].map(([value, label]) => (
          <article key={label} className={styles.statCard}>
            <strong>{value}</strong>
            <span>{label}</span>
          </article>
        ))}
      </div>
      <section className={styles.card}>
        <div className={styles.cardHeader}>
          <h2>About traveler</h2>
          <span>{profile.language} · {profile.timezone}</span>
        </div>
        <p className={styles.bodyText}>{profile.bio}</p>
      </section>
      <section className={styles.card}>
        <div className={styles.cardHeader}>
          <h2>Recent trips</h2>
          <button type="button" onClick={() => router.push("/dashboard/trips")}>View all</button>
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
              <strong>No trips yet</strong>
              <span>Create your first trip from the dashboard.</span>
            </div>
          )}
        </div>
      </section>
      <section className={styles.card}>
        <div className={styles.cardHeader}>
          <h2>Friends</h2>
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
            <strong>No friends yet</strong>
            <span>Friends added through invites will appear here.</span>
            <button type="button" className={styles.emptyActionBtn} onClick={() => setFriendModalOpen(true)}>
              <Plus size={16} /> Add friend
            </button>
          </div>
        )}
      </section>
      {friendModalOpen && (
        <ProfileAddFriendModal
          inviterName={profile.name || "Traveler"}
          onClose={() => setFriendModalOpen(false)}
          onAdd={addFriend}
          onCreateInviteLink={async () => {
            const invite = await createInviteLink(window.location.origin, {
              name: profile.name || "Traveler",
              email: profile.email || "",
              avatar: profile.avatar || initials(profile.name),
            });
            return invite.url;
          }}
        />
      )}
      <section className={styles.card}>
        <div className={styles.cardHeader}>
          <h2>Achievements</h2>
          <span>{achievements.length} unlocked</span>
        </div>
        {achievements.length ? (
          <div className={styles.badgeGrid}>
            {achievements.map((badge) => <span key={badge}>{badge}</span>)}
          </div>
        ) : (
          <div className={styles.emptyState}>
            <strong>No badges yet</strong>
            <span>Complete trips to unlock achievements.</span>
          </div>
        )}
      </section>
    </div>
  );
}

function EditProfileSection({ setStatus }: { setStatus: (message: string) => void }) {
  const { profile, updateProfile } = useProfileStore();
  const [draft, setDraft] = useState(profile);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft.name.trim()) return setStatus("Name required.");
    if (!/^\S+@\S+\.\S+$/.test(draft.email)) return setStatus("Valid email required.");
    updateProfile(draft);
    useAuthStore.setState((state) => ({
      user: state.user ? { ...state.user, name: draft.name, email: draft.email, avatar: draft.avatar } : state.user,
    }));
    setStatus("Profile saved.");
  }

  return (
    <form className={styles.formGrid} onSubmit={save}>
      <Field label="Name"><input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></Field>
      <Field label="Email"><input type="email" value={draft.email} onChange={(event) => setDraft({ ...draft, email: event.target.value })} /></Field>
      <Field label="Home city"><input value={draft.homeCity} onChange={(event) => setDraft({ ...draft, homeCity: event.target.value })} /></Field>
      <Field label="Language"><input value={draft.language} onChange={(event) => setDraft({ ...draft, language: event.target.value })} /></Field>
      <Field label="Timezone"><input value={draft.timezone} onChange={(event) => setDraft({ ...draft, timezone: event.target.value })} /></Field>
      <Field label="Bio"><textarea value={draft.bio} onChange={(event) => setDraft({ ...draft, bio: event.target.value })} /></Field>
      <button type="submit" className={styles.primaryBtn}><Save size={18} />Save profile</button>
    </form>
  );
}

function PreferencesSection({ setStatus }: { setStatus: (message: string) => void }) {
  const { preferences, updatePreferences } = useProfileStore();
  const [draft, setDraft] = useState({
    ...preferences,
    transport: Array.isArray(preferences.transport) ? preferences.transport : [],
  });

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    updatePreferences(draft);
    setStatus("Travel preferences saved.");
  }

  function toggleTransport(value: string) {
    setDraft((current) => ({
      ...current,
      transport: current.transport.includes(value)
        ? current.transport.filter((item) => item !== value)
        : [...current.transport, value],
    }));
  }

  return (
    <form className={styles.formGrid} onSubmit={save}>
      <Field label="Food"><input value={draft.food} onChange={(event) => setDraft({ ...draft, food: event.target.value })} /></Field>
      <Field label="Activity level">
        <select value={draft.activityLevel} onChange={(event) => setDraft({ ...draft, activityLevel: event.target.value as TravelPreferences["activityLevel"] })}>
          <option>Low</option><option>Medium</option><option>High</option>
        </select>
      </Field>
      <Field label="Pace">
        <select value={draft.pace} onChange={(event) => setDraft({ ...draft, pace: event.target.value as TravelPreferences["pace"] })}>
          <option>Relaxed</option><option>Balanced</option><option>Packed</option>
        </select>
      </Field>
      <Field label="Budget style">
        <select value={draft.budgetStyle} onChange={(event) => setDraft({ ...draft, budgetStyle: event.target.value as TravelPreferences["budgetStyle"] })}>
          <option>Saver</option><option>Balanced</option><option>Premium</option>
        </select>
      </Field>
      <div className={styles.fullField}>
        <span className={styles.labelText}>Transport</span>
        <div className={styles.chipGrid}>
          {["Train", "Bus", "Walking", "Car", "Flight", "Bike"].map((item) => (
            <button key={item} type="button" className={cn(draft.transport.includes(item) && styles.selectedChip)} onClick={() => toggleTransport(item)}>
              {item}
            </button>
          ))}
        </div>
      </div>
      <Field label="Accessibility"><textarea value={draft.accessibility} onChange={(event) => setDraft({ ...draft, accessibility: event.target.value })} /></Field>
      <Field label="Packing notes"><textarea value={draft.packingNotes} onChange={(event) => setDraft({ ...draft, packingNotes: event.target.value })} /></Field>
      <button type="submit" className={styles.primaryBtn}><Save size={18} />Save preferences</button>
    </form>
  );
}

function SecuritySection({ setStatus }: { setStatus: (message: string) => void }) {
  const { security, updateSecurity, revokeSession } = useProfileStore();
  const logout = useAuthStore((state) => state.logout);
  const sessions = security.sessions ?? [];

  return (
    <div className={styles.stack}>
      <section className={styles.card}>
        <div className={styles.settingRow}>
          <span><strong>Email verification</strong><small>{security.emailVerified ? "Confirmed account email." : "Email not confirmed."}</small></span>
          <button type="button" className={styles.secondaryBtn} onClick={() => { updateSecurity({ emailVerified: true }); setStatus("Verification marked complete."); }}>
            <CheckCircle2 size={18} />{security.emailVerified ? "Verified" : "Verify"}
          </button>
        </div>
        <div className={styles.settingRow}>
          <span><strong>Google account</strong><small>{security.googleConnected ? "Google login connected." : "Connect Google once OAuth env is ready."}</small></span>
          <button type="button" className={styles.secondaryBtn} onClick={() => { updateSecurity({ googleConnected: !security.googleConnected }); setStatus(security.googleConnected ? "Google disconnected." : "Google connected locally."); }}>
            {security.googleConnected ? "Disconnect" : "Connect"}
          </button>
        </div>
      </section>
      <section className={styles.card}>
        <div className={styles.cardHeader}><h2>Active sessions</h2><button type="button" onClick={() => { updateSecurity({ sessions: sessions.filter((session) => session.current) }); setStatus("Other sessions removed."); }}>Logout all others</button></div>
        <div className={styles.sessionList}>
          {sessions.map((session) => (
            <article key={session.id}>
              <span><strong>{session.device}</strong><small>{session.location} · {session.lastSeen}</small></span>
              {!session.current && <button type="button" onClick={() => revokeSession(session.id)}>Revoke</button>}
            </article>
          ))}
        </div>
      </section>
      <button type="button" className={styles.secondaryBtn} onClick={() => { logout(); setStatus("Logged out."); }}><LogOut size={18} />Logout current session</button>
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
  const { billing, updateBilling } = useProfileStore();
  const setTier = useSubscriptionStore((state) => state.setTier);
  const billingTier = normalizeBillingTier(billing.tier);
  const tierInfo = TIER_FEATURES[billingTier];

  function chooseTier(tier: SubscriptionTier) {
    updateBilling({ tier });
    setTier(tier);
    setStatus(`${TIER_FEATURES[tier].name} plan selected.`);
  }

  return (
    <div className={styles.billingGrid}>
      <section className={styles.card}>
        <span className={styles.kicker}>Current plan</span>
        <h2>{tierInfo.name}</h2>
        <p className={styles.price}>{tierInfo.price} € <small>/ month</small></p>
        <div className={styles.featureList}>{tierInfo.features.map((feature) => <span key={feature}><CheckCircle2 size={15} />{feature}</span>)}</div>
      </section>
      <section className={styles.card}>
        <div className={styles.cardHeader}><h2>Upgrade</h2><span>Pick plan</span></div>
        <div className={styles.planGrid}>
          {Object.values(SubscriptionTier).map((tier) => (
            <button key={tier} type="button" className={cn(styles.planChoice, billingTier === tier && styles.planActive)} onClick={() => chooseTier(tier)}>
              <strong>{TIER_FEATURES[tier].name}</strong>
              <span>{TIER_FEATURES[tier].price} €</span>
            </button>
          ))}
        </div>
      </section>
      <section className={styles.card}>
        <div className={styles.cardHeader}><h2>Payment method</h2><CreditCard size={20} /></div>
        <Field label="Card label">
          <input placeholder="Visa ending 4242" value={billing.paymentMethod} onChange={(event) => updateBilling({ paymentMethod: event.target.value })} />
        </Field>
      </section>
      <section className={styles.card}>
        <div className={styles.cardHeader}><h2>Invoices</h2><Download size={20} /></div>
        {billing.invoices.length ? billing.invoices.map((invoice) => (
          <div key={invoice.id} className={styles.invoiceRow}><span>{invoice.date}</span><strong>{invoice.amount}</strong><small>{invoice.status}</small></div>
        )) : (
          <div className={styles.emptyState}>
            <WalletCards size={42} />
            <strong>No invoices yet</strong>
            <span>Paid invoices will appear here after checkout integration.</span>
          </div>
        )}
      </section>
    </div>
  );
}

function NotificationsSection({ setStatus }: { setStatus: (message: string) => void }) {
  const { notifications, updateNotifications } = useProfileStore();
  const set = (key: keyof typeof notifications, value: boolean) => {
    updateNotifications({ [key]: value });
    setStatus("Notification settings saved.");
  };

  return (
    <section className={styles.card}>
      <Toggle label="Email notifications" desc="Trip summaries and account updates." checked={notifications.email} onChange={(value) => set("email", value)} />
      <Toggle label="Push notifications" desc="Fast reminders on active trips." checked={notifications.push} onChange={(value) => set("push", value)} />
      <Toggle label="Trip reminders" desc="Dates, transfers, checklists." checked={notifications.tripReminders} onChange={(value) => set("tripReminders", value)} />
      <Toggle label="Friend/group invites" desc="Social planning activity." checked={notifications.friendInvites} onChange={(value) => set("friendInvites", value)} />
      <Toggle label="Alesya suggestions" desc="AI helper route nudges." checked={notifications.alesyaSuggestions} onChange={(value) => set("alesyaSuggestions", value)} />
    </section>
  );
}

function PrivacySection({ setStatus }: { setStatus: (message: string) => void }) {
  const { privacy, updatePrivacy, exportRemoteProfile } = useProfileStore();
  const [draft, setDraft] = useState(privacy);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    updatePrivacy(draft);
    setStatus("Privacy settings saved.");
  }

  async function downloadExport() {
    const blob = new Blob([await exportRemoteProfile()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "vandrouka-profile-export.json";
    link.click();
    URL.revokeObjectURL(url);
    setStatus("Profile export downloaded.");
  }

  return (
    <form className={styles.formGrid} onSubmit={save}>
      <Field label="Profile visibility">
        <select value={draft.profileVisibility} onChange={(event) => setDraft({ ...draft, profileVisibility: event.target.value as PrivacySettings["profileVisibility"] })}>
          <option>Public</option><option>Friends</option><option>Private</option>
        </select>
      </Field>
      <Field label="Shared trips visibility">
        <select value={draft.sharedTripsVisibility} onChange={(event) => setDraft({ ...draft, sharedTripsVisibility: event.target.value as PrivacySettings["sharedTripsVisibility"] })}>
          <option>Friends</option><option>Invite-only</option><option>Private</option>
        </select>
      </Field>
      <div className={styles.fullField}>
        <Toggle label="Friend discovery" desc="Let friends find you by email/name." checked={draft.friendDiscovery} onChange={(value) => setDraft({ ...draft, friendDiscovery: value })} />
        <Toggle label="Product analytics" desc="Share anonymized usage for product quality." checked={draft.analytics} onChange={(value) => setDraft({ ...draft, analytics: value })} />
      </div>
      <button type="submit" className={styles.primaryBtn}><Save size={18} />Save privacy</button>
      <button type="button" className={styles.secondaryBtn} onClick={downloadExport}><Download size={18} />Export my data</button>
    </form>
  );
}

function SupportSection({ setStatus }: { setStatus: (message: string) => void }) {
  const { supportTickets, submitSupportTicket } = useProfileStore();
  const [type, setType] = useState("Bug report");
  const [message, setMessage] = useState("");
  const faqs = [
    {
      question: "How do I create a trip?",
      answer: "Go back to My Trips, press New Trip, then follow the trip creation flow. Your profile preferences are saved locally now and can be used by the trip wizard after merge.",
    },
    {
      question: "How do I invite friends?",
      answer: "Open Friends from the dashboard, use Add Friend, search by name or email, then add or copy an invite link. Current branch stores this interaction locally for the UI-ready merge.",
    },
    {
      question: "Where are invoices stored?",
      answer: "Invoices appear in Plan & billing after a paid plan/payment provider is connected. For now the invoice empty state is production-styled and ready for backend billing data.",
    },
  ];

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (message.trim().length < 8) return setStatus("Write at least 8 characters.");
    submitSupportTicket(type, message.trim());
    setMessage("");
    setStatus("Support ticket created.");
  }

  return (
    <div className={styles.stack}>
      <section className={styles.card}>
        <div className={styles.cardHeader}><h2>FAQ</h2><span>Fast answers</span></div>
        {faqs.map((item) => (
          <details key={item.question} className={styles.faqItem}>
            <summary>{item.question}</summary>
            <p>{item.answer}</p>
          </details>
        ))}
      </section>
      <form className={styles.formGrid} onSubmit={submit}>
        <Field label="Request type"><select value={type} onChange={(event) => setType(event.target.value)}><option>Bug report</option><option>Contact support</option><option>Feedback</option></select></Field>
        <Field label="Message"><textarea value={message} onChange={(event) => setMessage(event.target.value)} /></Field>
        <button type="submit" className={styles.primaryBtn}>Send request</button>
      </form>
      <section className={styles.card}>
        <div className={styles.cardHeader}><h2>Recent requests</h2><span>{supportTickets.length}</span></div>
        {supportTickets.length ? supportTickets.map((ticket) => (
          <div key={ticket.id} className={styles.invoiceRow}><span>{ticket.type}</span><strong>{ticket.status}</strong><small>{new Date(ticket.createdAt).toLocaleDateString()}</small></div>
        )) : <p className={styles.bodyText}>No support tickets yet.</p>}
      </section>
    </div>
  );
}

function DangerSection({ setStatus }: { setStatus: (message: string) => void }) {
  const { exportRemoteProfile, markDeleted } = useProfileStore();
  const logout = useAuthStore((state) => state.logout);
  const [confirm, setConfirm] = useState("");

  async function exportBeforeDelete() {
    const blob = new Blob([await exportRemoteProfile()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "vandrouka-before-delete.json";
    link.click();
    URL.revokeObjectURL(url);
    setStatus("Data exported.");
  }

  async function deleteLocalAccount() {
    if (confirm !== "DELETE") return setStatus("Type DELETE first.");
    markDeleted();
    await logout();
    setStatus("Local profile deleted and session closed.");
  }

  return (
    <div className={styles.stack}>
      <section className={styles.dangerCard}>
        <div><h2>Export data first</h2><p>Download profile/preferences before destructive actions.</p></div>
        <button type="button" className={styles.secondaryBtn} onClick={exportBeforeDelete}><Download size={18} />Export data</button>
      </section>
      <section className={styles.dangerCard}>
        <div><h2>Logout all devices</h2><p>Ends current browser session locally. Backend merge should revoke server refresh tokens.</p></div>
        <button type="button" className={styles.secondaryBtn} onClick={() => { logout(); setStatus("Logged out."); }}><LogOut size={18} />Logout</button>
      </section>
      <section className={styles.dangerCard}>
        <div><h2>Delete account</h2><p>Type DELETE. Local persisted profile resets; backend merge should call account deletion API.</p></div>
        <input value={confirm} onChange={(event) => setConfirm(event.target.value)} placeholder="DELETE" />
        <button type="button" className={styles.dangerBtn} onClick={deleteLocalAccount}><Trash2 size={18} />Delete local account</button>
      </section>
    </div>
  );
}

function sectionTitle(section: ProfileSection) {
  return SECTION_ROUTES.find((item) => item.id === section)?.label ?? "Profile";
}

export function ProfileScreen({ section = "overview" }: { section?: ProfileSection }) {
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const { profile, updateProfile, loadRemoteProfile } = useProfileStore();
  const [status, setStatus] = useState("");
  const displayProfile = {
    ...profile,
    name: profile.name || user?.name || "Traveler",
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
      default: return <OverviewSection />;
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
    setStatus("Avatar updated.");
  }

  async function uploadCover(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    updateProfile({ cover: await readFileAsDataUrl(file) });
    setStatus("Cover updated.");
  }

  return (
    <main className={styles.page}>
      <header className={styles.mobileTop}>
        <button type="button" onClick={() => router.push("/dashboard/trips")}>Vandrouka</button>
        <i
          className={displayProfile.avatar ? undefined : styles.avatarFallback}
          style={displayProfile.avatar ? { backgroundImage: `url("${displayProfile.avatar}")` } : undefined}
        >
          {!displayProfile.avatar && initials(displayProfile.name)}
        </i>
      </header>
      <section className={styles.canvas}>
        <header className={styles.desktopTop}>
          <button type="button" className={styles.desktopBrand} onClick={() => router.push("/dashboard/trips")}>
            Vandrouka<span>Profile center</span>
          </button>
          <button type="button" className={styles.backDashboard} onClick={() => router.push("/dashboard/trips")}>
            Back to dashboard
          </button>
        </header>
        <ProfileHeader profile={displayProfile} active={section} onAvatar={uploadAvatar} onCover={uploadCover} />
        <div className={styles.contentGrid}>
          <SectionNav active={section} />
          <div className={styles.content}>
            <div className={styles.pageTitle}>
              <span>Settings</span>
              <h2>{sectionTitle(section)}</h2>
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
              {item.icon}<span>{item.label.split(" ")[0]}</span>
            </button>
        ))}
      </nav>
    </main>
  );
}
