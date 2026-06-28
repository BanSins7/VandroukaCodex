"use client";

import {
  ArrowLeft,
  Bell,
  CalendarDays,
  Cloud,
  Clock3,
  Compass,
  Globe2,
  Mail,
  MapPin,
  MessageCircle,
  Newspaper,
  Plus,
  Search,
  Send,
  Sparkles,
  UserRound,
  Trash2,
  UsersRound,
  X,
} from "lucide-react";
import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/authStore";
import { type FriendModel, useFriendsStore } from "@/store/friendsStore";
import { useProfileStore } from "@/store/profileStore";
import { useSubscriptionStore } from "@/store/subscriptionStore";
import { useTripsStore, type Trip } from "@/store/tripsStore";
import { TIER_FEATURES } from "@/types/subscription";
import styles from "./PersonalSessionPage.module.scss";

type View = "trips" | "news" | "friends";
type TripStatus = "planned" | "in-progress" | "completed";

interface TripCardModel {
  id: string;
  name: string;
  startDate?: string;
  endDate?: string;
  status: TripStatus;
  image: string;
  members: string[];
  hasTransport?: boolean;
}

interface NewsItem {
  id: string;
  tag: string;
  title: string;
  desc: string;
  time: string;
  image: string;
  body: string[];
}

const ENDPOINTS = {
  newTrip: "/onboarding",
  trips: "/dashboard/trips",
  news: "/dashboard/news",
  friends: "/dashboard/friends",
  plan: "/dashboard/profile/billing",
  profile: "/dashboard/profile",
  preferences: "/dashboard/profile/preferences",
  support: "/dashboard/profile/support",
  trip: (id: string) => `/dashboard/trip/${id}`,
  article: (id: string) => `/dashboard/news/${id}`,
  assistant: "/dashboard/assistant",
} as const;

const DEMO_TRIPS = [
  {
    id: "demo-swiss-alps",
    name: "Swiss Alps Hiking",
    startDate: "2026-07-14",
    endDate: "2026-07-21",
    status: "planned",
    image: "https://images.unsplash.com/photo-1506905925346-21bda4d32df4?auto=format&fit=crop&w=900&q=85",
    members: ["Alex", "Mira", "Noah"],
  },
  {
    id: "demo-tokyo",
    name: "Tokyo Exploration",
    startDate: "2026-10-05",
    endDate: "2026-10-18",
    status: "in-progress",
    image: "https://images.unsplash.com/photo-1540959733332-eab4deabeeaf?auto=format&fit=crop&w=900&q=85",
    members: [],
    hasTransport: true,
  },
  {
    id: "demo-bali",
    name: "Bali Retreat",
    startDate: "2023-01-10",
    endDate: "2023-01-24",
    status: "completed",
    image: "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=900&q=85",
    members: [],
  },
] satisfies TripCardModel[];

const NEWS: NewsItem[] = [
  {
    id: "eco-resorts",
    tag: "Sustainability",
    title: "Top 5 Eco-Friendly Resorts for Conscious Travelers",
    desc: "Experience luxury without the footprint. These sustainable havens offer comfort, local food, and low-impact stays.",
    time: "2 hours ago",
    image: "https://images.unsplash.com/photo-1571896349842-33c89424de2d?auto=format&fit=crop&w=1000&q=85",
    body: [
      "Eco travel works best when comfort and responsibility feel like one decision. Choose places that publish energy, waste, and local hiring practices.",
      "Look for refill stations, regional menus, walkable locations, and clear transport options. Small details reduce trip friction and keep plans realistic.",
      "Before booking, ask whether activities support local guides. Best resorts connect you to nearby culture instead of hiding you from it.",
    ],
  },
  {
    id: "tokyo-cafes",
    tag: "Food & Drink",
    title: "Tokyo's Newest Hidden Cafes Worth Planning Around",
    desc: "From tucked-away alleyways to unmarked doors, discover quiet coffee stops with strong design and better pacing.",
    time: "5 hours ago",
    image: "https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=1000&q=85",
    body: [
      "Hidden cafes are useful anchor points for long city days. They give groups a natural rest, a bathroom stop, and a place to adjust the route.",
      "Save cafes by neighborhood, not popularity. Tokyo rewards short walks and precise timing more than chasing one viral address across town.",
      "For group trips, add one flexible cafe slot per day. It keeps energy high without turning food into another stressful reservation.",
    ],
  },
  {
    id: "northern-lights",
    tag: "Adventure",
    title: "Ultimate Guide to Northern Lights Timing",
    desc: "Everything you need to know to catch aurora: season, skies, backup plans, and warm-route logistics.",
    time: "1 day ago",
    image: "https://images.unsplash.com/photo-1483347756197-71ef80e95f73?auto=format&fit=crop&w=1000&q=85",
    body: [
      "Aurora trips need patience. Plan three nights minimum, keep evenings open, and avoid packing daytime routes too tightly.",
      "Cloud cover matters as much as solar activity. Track multiple viewing spots so drivers can move safely when weather shifts.",
      "Warm layers, snacks, offline maps, and a known return route turn a cold wait into a good story instead of group misery.",
    ],
  },
  {
    id: "europe-budget",
    tag: "Tips",
    title: "How to Travel Europe on a Practical Budget",
    desc: "Expert tips on cheap flights, affordable stays, regional trains, and avoiding small costs that silently stack.",
    time: "2 days ago",
    image: "https://images.unsplash.com/photo-1529154036614-a60975f5c760?auto=format&fit=crop&w=1000&q=85",
    body: [
      "Budget travel starts with route shape. Fewer bases and smarter transfers usually save more than one lucky hotel deal.",
      "Use price alerts, but protect arrival time. A cheap flight that lands after public transport closes can become expensive fast.",
      "Track shared costs daily. Small balances are easy to settle; forgotten group expenses create tension at trip end.",
    ],
  },
];

function statusForTrip(trip: Trip): TripStatus {
  const now = Date.now();
  const start = trip.startDate ? new Date(trip.startDate).getTime() : Number.POSITIVE_INFINITY;
  const end = trip.endDate ? new Date(trip.endDate).getTime() : Number.POSITIVE_INFINITY;
  if (Number.isFinite(end) && end < now) return "completed";
  if (Number.isFinite(start) && start <= now && now <= end) return "in-progress";
  return "planned";
}

function formatDateRange(startDate?: string, endDate?: string) {
  if (!startDate && !endDate) return "Dates not set";
  const format = (value: string) =>
    new Intl.DateTimeFormat("en", { month: "short", day: "2-digit" }).format(new Date(value));
  if (startDate && endDate) return `${format(startDate)} - ${format(endDate)}`;
  return format(startDate ?? endDate!);
}

function tripImage(index: number) {
  const images = [
    "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=900&q=85",
    "https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=900&q=85",
    "https://images.unsplash.com/photo-1500534314209-a25ddb2bd429?auto=format&fit=crop&w=900&q=85",
  ];
  return images[index % images.length];
}

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("");
}

function ActionButton({
  endpoint,
  children,
  className,
  label,
  onClick,
}: {
  endpoint: string;
  children: React.ReactNode;
  className?: string;
  label: string;
  onClick?: () => void;
}) {
  const router = useRouter();

  return (
    <button
      type="button"
      className={className}
      data-endpoint={endpoint}
      aria-label={label}
      onClick={onClick ?? (() => router.push(endpoint))}
    >
      {children}
    </button>
  );
}

function ContextPills() {
  const [locationLabel, setLocationLabel] = useState("Use my location");
  const [loadingLocation, setLoadingLocation] = useState(false);

  useEffect(() => {
    const saved = window.localStorage.getItem("vandrouka.location.label");
    if (saved) setLocationLabel(saved);
  }, []);

  async function detectLocation() {
    if (!navigator.geolocation) {
      setLocationLabel("Location unavailable");
      return;
    }

    setLoadingLocation(true);
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        try {
          const response = await fetch(
            `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${coords.latitude}&longitude=${coords.longitude}&localityLanguage=en`,
          );
          const data = await response.json() as { city?: string; locality?: string; countryCode?: string };
          const city = data.city || data.locality;
          const label = city && data.countryCode ? `${city}, ${data.countryCode}` : `${coords.latitude.toFixed(2)}, ${coords.longitude.toFixed(2)}`;
          window.localStorage.setItem("vandrouka.location.label", label);
          setLocationLabel(label);
        } catch {
          const fallback = `${coords.latitude.toFixed(2)}, ${coords.longitude.toFixed(2)}`;
          window.localStorage.setItem("vandrouka.location.label", fallback);
          setLocationLabel(fallback);
        } finally {
          setLoadingLocation(false);
        }
      },
      () => {
        setLocationLabel("Location blocked");
        setLoadingLocation(false);
      },
      { enableHighAccuracy: false, timeout: 7000, maximumAge: 1000 * 60 * 20 },
    );
  }

  return (
    <div className={styles.contextPills}>
      <span className={styles.pill}><Cloud size={18} />18° Cloudy</span>
      <button type="button" className={styles.pill} onClick={detectLocation}>
        <MapPin size={18} />{loadingLocation ? "Detecting..." : locationLabel}
      </button>
    </div>
  );
}

function TripCard({ trip, onOpen }: { trip: TripCardModel; onOpen: (tripId: string) => void }) {
  return (
    <article className={styles.tripCard}>
      <ActionButton
        endpoint={ENDPOINTS.trip(trip.id)}
        className={styles.tripHitArea}
        label={`Open ${trip.name}`}
        onClick={() => onOpen(trip.id)}
      >
        <span className={styles.srOnly}>Open {trip.name}</span>
      </ActionButton>
      <div className={styles.tripImage} style={{ backgroundImage: `url("${trip.image}")` }}>
        {trip.members.length > 0 && (
          <div className={styles.avatarStack}>
            {trip.members.slice(0, 2).map((member) => <span key={member} className={styles.avatarMini}>{initials(member)}</span>)}
            {trip.members.length > 2 && <span className={styles.avatarMore}>+{trip.members.length - 2}</span>}
          </div>
        )}
      </div>
      <div className={styles.tripBody}>
        <h2>{trip.name}</h2>
        <p className={styles.tripDate}><CalendarDays size={16} />{formatDateRange(trip.startDate, trip.endDate)}</p>
        <div className={styles.tripFooter}>
          <span className={cn(styles.status, styles[trip.status])}>{trip.status.replace("-", " ")}</span>
          {trip.hasTransport && <span className={styles.transportBadge}><Globe2 size={15} /></span>}
        </div>
      </div>
    </article>
  );
}

function TripsView({
  tripCards,
  onOpenTrip,
}: {
  tripCards: TripCardModel[];
  onOpenTrip: (tripId: string) => void;
}) {
  return (
    <>
      <header className={styles.header}><h1>My Trips</h1><ContextPills /></header>
      <div className={styles.tripGrid}>
        <ActionButton endpoint={ENDPOINTS.newTrip} className={styles.createCard} label="Create new trip">
          <span className={styles.createIcon}><Plus size={28} /></span>
          <strong>Create New Trip</strong>
          <span>Start planning your next adventure</span>
        </ActionButton>
        {tripCards.map((trip) => <TripCard key={trip.id} trip={trip} onOpen={onOpenTrip} />)}
      </div>
    </>
  );
}

function AddFriendModal({
  onClose,
  onAdd,
  onCreateInviteLink,
  inviter,
}: {
  onClose: () => void;
  onAdd: (friend: FriendModel) => void;
  onCreateInviteLink: () => Promise<string>;
  inviter: { name: string; email: string };
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [inviteLink, setInviteLink] = useState("");
  const [copyStatus, setCopyStatus] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const displayName = name.trim() || email.split("@")[0] || "New Friend";
    onAdd({
      id: `friend-${Date.now()}`,
      name: displayName,
      email: email.trim(),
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
      <form className={styles.modalCard} onSubmit={submit} onMouseDown={(event) => event.stopPropagation()}>
        <div className={styles.modalHeader}>
          <h2>Add travel buddy</h2>
          <button type="button" onClick={onClose}><X size={18} /></button>
        </div>
        <div className={styles.inviteLinkBox}>
          <span>Invite link</span>
          <p>Copy once, send anywhere. When opened, {inviter.name} becomes connectable as a travel buddy.</p>
          <button type="button" className={styles.copyInviteBtn} onClick={copyInviteLink}>Copy invite link</button>
          {inviteLink && <code>{inviteLink}</code>}
          {copyStatus && <small role="status">{copyStatus}</small>}
        </div>
        <label>Name<input value={name} onChange={(event) => setName(event.target.value)} placeholder="Mila Rossi" /></label>
        <label>Email<input required type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="friend@example.com" /></label>
        <button type="submit" className={styles.modalPrimary}><Mail size={18} />Send invite</button>
      </form>
    </div>
  );
}

function FriendsView({
  friends,
  onRemove,
  onOpenAdd,
  inviteStatus,
}: {
  friends: FriendModel[];
  onRemove: (id: string) => void;
  onOpenAdd: () => void;
  inviteStatus?: string;
}) {
  const [query, setQuery] = useState("");
  const normalizedQuery = query.trim().toLowerCase();
  const filtered = normalizedQuery
    ? friends.filter((friend) => `${friend.name} ${friend.email} ${friend.note}`.toLowerCase().includes(normalizedQuery))
    : friends;

  return (
    <>
      <header className={styles.header}><h1>Friends</h1><ContextPills /></header>
      {inviteStatus && <p className={styles.inviteStatus} role="status">{inviteStatus}</p>}
      <div className={styles.friendsToolbar}>
        <label className={styles.searchBox}><Search size={20} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find friends..." /></label>
        <button type="button" className={styles.addFriendBtn} onClick={onOpenAdd}><UsersRound size={18} /> Add Friend</button>
      </div>
      <h2 className={styles.sectionTitle}>My Travel Buddies <span>{friends.length}</span></h2>
      <div className={styles.friendGrid}>
        {filtered.map((friend) => (
          <article key={friend.id} className={styles.friendCard}>
            <span className={styles.friendAvatar}>{friend.avatar}<i className={cn(friend.online && styles.online, friend.away && styles.away)} /></span>
            <div>
              <strong>{friend.name}</strong>
              <p>{friend.note}</p>
              <span className={styles.sharedBadge}>{friend.shared} Shared</span>
            </div>
            <button type="button" className={styles.removeFriend} onClick={() => onRemove(friend.id)}><Trash2 size={14} />Remove</button>
          </article>
        ))}
        {!filtered.length && <p className={styles.emptyState}>No friends match {query}.</p>}
      </div>
    </>
  );
}

function NewsView({
  activeArticle,
  onOpenArticle,
  onBack,
}: {
  activeArticle: NewsItem | null;
  onOpenArticle: (article: NewsItem) => void;
  onBack: () => void;
}) {
  if (activeArticle) {
    return (
      <article className={styles.articlePage}>
        <button type="button" className={styles.backButton} onClick={onBack}><ArrowLeft size={18} />Back to news</button>
        <div className={styles.articleHero} style={{ backgroundImage: `linear-gradient(0deg, rgba(0,0,0,.58), rgba(0,0,0,.12)), url("${activeArticle.image}")` }}>
          <span>{activeArticle.tag}</span>
          <h1>{activeArticle.title}</h1>
          <p><Clock3 size={16} />{activeArticle.time}</p>
        </div>
        <div className={styles.articleBody}>
          {activeArticle.body.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
        </div>
      </article>
    );
  }

  return (
    <>
      <header className={styles.header}><h1>News</h1><ContextPills /></header>
      <button type="button" className={styles.featuredNews} onClick={() => onOpenArticle(NEWS[0])}>
        <div>
          <span>Featured</span>
          <h2>10 Hidden Gems in the Swiss Alps for your Next Summer Hike</h2>
          <p>Discover untouched trails, secret alpine lakes, and quaint mountain villages off the beaten path for an unforgettable adventure.</p>
        </div>
      </button>
      <h2 className={styles.latestTitle}>Latest Updates</h2>
      <div className={styles.newsGrid}>
        {NEWS.map((item) => (
          <button key={item.id} type="button" className={styles.newsCard} onClick={() => onOpenArticle(item)}>
            <div className={styles.newsImage} style={{ backgroundImage: `linear-gradient(135deg, rgba(116,69,109,.22), rgba(255,255,255,.1)), url("${item.image}")` }}><span>{item.tag}</span></div>
            <div className={styles.newsBody}>
              <h3>{item.title}</h3>
              <p>{item.desc}</p>
              <small><Clock3 size={15} />{item.time}</small>
            </div>
          </button>
        ))}
      </div>
    </>
  );
}

function AlesyaOverlay({ onClose }: { onClose: () => void }) {
  const [messages, setMessages] = useState([
    { role: "assistant", text: "Hi, I am Alesya. Ask about routes, trip timing, packing, budget, or where to start." },
  ]);
  const [draft, setDraft] = useState("");

  function sendMessage(event?: FormEvent<HTMLFormElement>, quick?: string) {
    event?.preventDefault();
    const text = (quick ?? draft).trim();
    if (!text) return;
    setMessages((current) => [
      ...current,
      { role: "user", text },
      {
        role: "assistant",
        text: "Good direction. I would split this into route, transport, stay, and backup plan. Next backend merge can connect this panel to RAG/AI endpoint.",
      },
    ]);
    setDraft("");
  }

  return (
    <div className={styles.alesyaLayer}>
      <button type="button" className={styles.alesyaScrim} onClick={onClose} aria-label="Close Alesya" />
      <aside className={styles.alesyaPanel} aria-label="Alesya chat">
        <div className={styles.alesyaHeader}>
          <span><Sparkles size={18} />Alesya</span>
          <button type="button" onClick={onClose}><X size={18} /></button>
        </div>
        <div className={styles.alesyaBody}>
          <div className={styles.alesyaIntro}>
            <h2>Travel co-pilot</h2>
            <p>Ask Alesya to shape route, compare days, suggest transport, or prepare checklist.</p>
          </div>
          <div className={styles.quickPrompts}>
            {["Plan 3 days", "Optimize route", "Budget ideas"].map((prompt) => (
              <button key={prompt} type="button" onClick={() => sendMessage(undefined, prompt)}>{prompt}</button>
            ))}
          </div>
          <div className={styles.chatLog}>
            {messages.map((message, index) => (
              <div key={`${message.role}-${index}`} className={cn(styles.chatBubble, message.role === "user" && styles.userBubble)}>
                {message.text}
              </div>
            ))}
          </div>
          <form className={styles.chatForm} onSubmit={sendMessage}>
            <input value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Ask Alesya..." />
            <button type="submit" data-endpoint={ENDPOINTS.assistant}><Send size={18} /></button>
          </form>
        </div>
      </aside>
    </div>
  );
}

export function PersonalSessionPage({
  initialView = "trips",
  initialArticleId,
}: {
  initialView?: View;
  initialArticleId?: string;
}) {
  const router = useRouter();
  const { trips, setActiveTrip } = useTripsStore();
  const { user } = useAuthStore();
  const profile = useProfileStore((state) => state.profile);
  const { tier } = useSubscriptionStore();
  const tierInfo = TIER_FEATURES[tier];
  const [view, setView] = useState<View>(initialView);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [alesyaOpen, setAlesyaOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const profileWrapRef = useRef<HTMLDivElement | null>(null);
  const friends = useFriendsStore((state) => state.friends);
  const addFriend = useFriendsStore((state) => state.addFriend);
  const removeFriend = useFriendsStore((state) => state.removeFriend);
  const createInviteLink = useFriendsStore((state) => state.createInviteLink);
  const acceptInvite = useFriendsStore((state) => state.acceptInvite);
  const loadRemoteFriends = useFriendsStore((state) => state.loadRemoteFriends);
  const [friendModalOpen, setFriendModalOpen] = useState(false);
  const [inviteStatus, setInviteStatus] = useState("");
  const [activeArticle, setActiveArticle] = useState<NewsItem | null>(
    initialArticleId ? NEWS.find((article) => article.id === initialArticleId) ?? null : null,
  );

  const tripCards = useMemo<TripCardModel[]>(() => {
    if (!trips.length) return DEMO_TRIPS;
    return trips.slice(0, 6).map((trip, index) => ({
      id: trip.id,
      name: trip.name || "Untitled Trip",
      startDate: trip.startDate,
      endDate: trip.endDate,
      status: statusForTrip(trip),
      image: tripImage(index),
      members: (trip.members ?? []).map((member) => member.name).filter(Boolean),
      hasTransport: Boolean(trip.route?.points?.length),
    }));
  }, [trips]);

  useEffect(() => {
    if (!profileOpen) return;

    function closeOnOutsideClick(event: MouseEvent) {
      if (!profileWrapRef.current?.contains(event.target as Node)) {
        setProfileOpen(false);
      }
    }

    document.addEventListener("mousedown", closeOnOutsideClick);
    return () => document.removeEventListener("mousedown", closeOnOutsideClick);
  }, [profileOpen]);

  useEffect(() => {
    void loadRemoteFriends();
  }, [loadRemoteFriends]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const invite = params.get("invite");
    if (!invite) return;

    void acceptInvite(invite).then((result) => {
      setView("friends");
      setInviteStatus(result.message);
      params.delete("invite");
      const cleanSearch = params.toString();
      const cleanUrl = `${window.location.pathname}${cleanSearch ? `?${cleanSearch}` : ""}${window.location.hash}`;
      window.history.replaceState(null, "", cleanUrl);
    });
  }, [acceptInvite]);

  async function makeFriendInviteLink() {
    const invite = await createInviteLink(window.location.origin, {
      name: profile.name || user?.name || "Vandrouka traveler",
      email: profile.email || user?.email || "traveler@vandrouka.local",
      avatar: initials(profile.name || user?.name || "Vandrouka traveler") || "VT",
    });
    return invite.url;
  }

  function openTrip(tripId: string) {
    setActiveTrip(tripId);
    router.push(ENDPOINTS.trip(tripId));
  }

  function switchView(next: View) {
    setView(next);
    setActiveArticle(null);
    router.push(next === "trips" ? ENDPOINTS.trips : next === "news" ? ENDPOINTS.news : ENDPOINTS.friends);
  }

  function openArticle(article: NewsItem) {
    setView("news");
    setActiveArticle(article);
    router.push(ENDPOINTS.article(article.id));
  }

  function backToNews() {
    setView("news");
    setActiveArticle(null);
    router.push(ENDPOINTS.news);
  }

  return (
    <main className={styles.page}>
      <div className={styles.chrome}>
        <header className={styles.mobileHeader}>
          <button type="button" className={styles.mobileBrand} onClick={() => router.push(ENDPOINTS.trips)}>Vandrouka</button>
          <button type="button" aria-label="Notifications" className={styles.mobileIcon}><Bell size={22} /></button>
        </header>
        <aside className={styles.sidebar}>
          <div className={styles.sidebarTop}>
            <button type="button" className={styles.brand} onClick={() => router.push(ENDPOINTS.trips)}>
              <strong>Vandrouka</strong><span>Travel Planner</span>
            </button>
            <div className={cn(styles.dropdownWrap, dropdownOpen && styles.dropdownWrapOpen)}>
              <button type="button" data-control="trip-filter" className={cn(styles.filterSelect, dropdownOpen && styles.open)} onClick={() => setDropdownOpen((v) => !v)}>
                <span>All Trips</span><span className={styles.chevrons}>⌄</span>
              </button>
              {dropdownOpen && (
                <div className={styles.dropdownMenu}>
                  {tripCards.map((trip) => (
                    <button key={trip.id} type="button" onClick={() => { setDropdownOpen(false); openTrip(trip.id); }}>
                      {trip.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <ActionButton endpoint={ENDPOINTS.newTrip} className={styles.newTripButton} label="Create new trip" onClick={() => router.push(ENDPOINTS.newTrip)}><Plus size={19} /><span>New Trip</span></ActionButton>
            <nav className={styles.nav}>
              <button type="button" data-view="news" data-endpoint={ENDPOINTS.news} className={cn(styles.navItem, view === "news" && styles.active)} onClick={() => switchView("news")}><Newspaper size={18} /><span>News</span></button>
              <button type="button" data-view="trips" data-endpoint={ENDPOINTS.trips} className={cn(styles.navItem, view === "trips" && styles.active)} onClick={() => switchView("trips")}><Compass size={18} /><span>My Trips</span></button>
              <button type="button" data-view="friends" data-endpoint={ENDPOINTS.friends} className={cn(styles.navItem, view === "friends" && styles.active)} onClick={() => switchView("friends")}><UsersRound size={19} /><span>Friends</span></button>
            </nav>
          </div>
          <div className={styles.sidebarBottom}>
            <ActionButton endpoint={ENDPOINTS.plan} className={styles.planCard} label="Open plan settings" onClick={() => router.push(ENDPOINTS.plan)}>
              <span className={styles.planTop}><span>Your plan</span><strong>{tierInfo.price} €</strong></span>
              <strong className={styles.planName}>{tierInfo.name}</strong>
              <span className={styles.upgradeText}>Upgrade plan {"->"}</span>
            </ActionButton>
            <div className={styles.profileWrap} ref={profileWrapRef}>
              {profileOpen && (
                <div className={styles.profileDropup}>
                  <button type="button" data-endpoint={ENDPOINTS.profile} onClick={() => router.push(ENDPOINTS.profile)}><UserRound size={16} />View profile</button>
                  <button type="button" data-endpoint={ENDPOINTS.preferences} onClick={() => router.push(ENDPOINTS.preferences)}><Sparkles size={16} />Preferences</button>
                  <button type="button" data-endpoint={ENDPOINTS.plan} onClick={() => router.push(ENDPOINTS.plan)}><Globe2 size={16} />Plan & billing</button>
                  <button type="button" data-endpoint={ENDPOINTS.friends} onClick={() => switchView("friends")}><UsersRound size={16} />Friends</button>
                  <button type="button" data-endpoint={ENDPOINTS.support} onClick={() => router.push(ENDPOINTS.support)}><MessageCircle size={16} />Help center</button>
                </div>
              )}
              <button
                type="button"
                className={cn(styles.profileChip, profileOpen && styles.profileChipOpen)}
                aria-expanded={profileOpen}
                aria-haspopup="menu"
                onClick={() => setProfileOpen((value) => !value)}
              >
                <span className={styles.profileAvatar}>{initials(profile.name || user?.name || "Alex Wander") || "AW"}</span>
                <span><strong>{profile.name || user?.name || "Alex Wander"}</strong><small>View Profile</small></span>
              </button>
            </div>
          </div>
        </aside>
        <section className={styles.content}>
          <div className={styles.mobileControls}>
            <button type="button" data-control="mobile-trip-filter" className={styles.mobileFilter} onClick={() => setDropdownOpen((value) => !value)}>All Trips <span>⌄</span></button>
            <button type="button" className={styles.mobileNewTrip} onClick={() => router.push(ENDPOINTS.newTrip)}><Plus size={18} />New Trip</button>
            {dropdownOpen && (
              <div className={styles.mobileDropdown}>
                {tripCards.map((trip) => (
                  <button key={trip.id} type="button" onClick={() => { setDropdownOpen(false); openTrip(trip.id); }}>
                    {trip.name}
                  </button>
                ))}
              </div>
            )}
          </div>
          {view === "trips" && <TripsView tripCards={tripCards} onOpenTrip={openTrip} />}
          {view === "friends" && (
            <FriendsView
              friends={friends}
              onOpenAdd={() => setFriendModalOpen(true)}
              onRemove={removeFriend}
              inviteStatus={inviteStatus}
            />
          )}
          {view === "news" && (
            <NewsView
              activeArticle={activeArticle}
              onOpenArticle={openArticle}
              onBack={backToNews}
            />
          )}
          <button type="button" aria-label="Open Alesya chat" className={styles.aiFab} onClick={() => setAlesyaOpen(true)}><MessageCircle size={24} /></button>
        </section>
        {alesyaOpen && <AlesyaOverlay onClose={() => setAlesyaOpen(false)} />}
        {friendModalOpen && (
          <AddFriendModal
            onClose={() => setFriendModalOpen(false)}
            onAdd={addFriend}
            onCreateInviteLink={makeFriendInviteLink}
            inviter={{ name: profile.name || user?.name || "Vandrouka traveler", email: profile.email || user?.email || "traveler@vandrouka.local" }}
          />
        )}
        <nav className={styles.mobileBottomNav}>
          <button type="button" className={view === "news" ? styles.active : undefined} onClick={() => switchView("news")}><Newspaper size={22} /><span>News</span></button>
          <button type="button" className={view === "trips" ? styles.active : undefined} onClick={() => switchView("trips")}><Compass size={22} /><span>My Trips</span></button>
          <button type="button" className={view === "friends" ? styles.active : undefined} onClick={() => switchView("friends")}><UsersRound size={22} /><span>Friends</span></button>
          <button type="button" onClick={() => router.push(ENDPOINTS.profile)}><UserRound size={22} /><span>Profile</span></button>
        </nav>
      </div>
    </main>
  );
}
