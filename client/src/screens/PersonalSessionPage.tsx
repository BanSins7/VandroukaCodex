"use client";

import {
  ArrowLeft,
  Bell,
  CalendarDays,
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudRain,
  CloudSnow,
  Clock3,
  Compass,
  Globe2,
  Loader2,
  Mail,
  MapPin,
  MessageCircle,
  Newspaper,
  Plus,
  Search,
  Snowflake,
  Sun,
  Trash2,
  UserRound,
  UsersRound,
  X,
} from "lucide-react";
import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import { DEFAULT_LOCALE, getLocaleFromPath, stripLocaleFromPath, withLocale } from "@/i18n/locales";
import { useAuthStore } from "@/store/authStore";
import { type FriendModel, useFriendsStore } from "@/store/friendsStore";
import { type NewsItem, useNewsStore } from "@/store/newsStore";
import { useProfileStore } from "@/store/profileStore";
import { useSubscriptionStore } from "@/store/subscriptionStore";
import { useTripsStore, type Trip } from "@/store/tripsStore";
import { getListedTrips } from "@/lib/tripList";
import { getTripCardLocationSlides } from "@/lib/tripCardLocations";
import { SubscriptionTier, TIER_FEATURES } from "@/types/subscription";
import { subscriptionTierName } from "@/lib/subscriptionI18n";
import { DashboardAlesyaWidget } from "@/components/alesya/DashboardAlesyaWidget";
import { TripCardLocationSlider } from "@/components/trips/TripCardLocationSlider";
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
  locations: ReturnType<typeof getTripCardLocationSlides>;
  members: string[];
  hasTransport?: boolean;
}

const ENDPOINTS = {
  newTrip: "/onboarding",
  trips: "/dashboard/trips",
  news: "/dashboard/news",
  friends: "/dashboard/friends",
  plan: "/dashboard/profile/billing",
  profile: "/dashboard/profile",
  support: "/dashboard/profile/support",
  trip: (id: string) => `/dashboard/trip/${id}`,
  article: (id: string) => `/dashboard/news/${id}`,
  assistant: "/dashboard/assistant",
} as const;

function personalViewFromPath(pathname: string, fallback: View = "trips"): View {
  const path = stripLocaleFromPath(pathname).replace(/\/$/, "") || "/";
  if (path === "/dashboard/friends" || path.startsWith("/dashboard/friends/")) return "friends";
  if (path === "/dashboard/news" || path.startsWith("/dashboard/news/")) return "news";
  if (path === "/dashboard/trips" || path.startsWith("/dashboard/trips/") || path === "/dashboard") {
    return "trips";
  }
  return fallback;
}

function articleIdFromPath(pathname: string): string | null {
  const path = stripLocaleFromPath(pathname).replace(/\/$/, "") || "/";
  const match = path.match(/^\/dashboard\/news\/([^/]+)$/);
  return match?.[1] ?? null;
}

function statusForTrip(trip: Trip): TripStatus {
  const now = Date.now();
  const start = trip.startDate ? new Date(trip.startDate).getTime() : Number.POSITIVE_INFINITY;
  const end = trip.endDate ? new Date(trip.endDate).getTime() : Number.POSITIVE_INFINITY;
  if (Number.isFinite(end) && end < now) return "completed";
  if (Number.isFinite(start) && start <= now && now <= end) return "in-progress";
  return "planned";
}

function formatDateRange(startDate: string | undefined, endDate: string | undefined, locale: string, emptyLabel: string) {
  if (!startDate && !endDate) return emptyLabel;
  const format = (value: string) =>
    new Intl.DateTimeFormat(locale, { month: "short", day: "2-digit" }).format(new Date(value));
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
  const pathname = usePathname();
  const locale = getLocaleFromPath(pathname ?? "") ?? DEFAULT_LOCALE;
  const localizedEndpoint = withLocale(endpoint, locale);

  return (
    <button
      type="button"
      className={className}
      data-endpoint={endpoint}
      aria-label={label}
      onClick={onClick ?? (() => router.push(localizedEndpoint))}
    >
      {children}
    </button>
  );
}

type WeatherInfo = { key: string; Icon: typeof Cloud };

const WEATHER_BY_CODE: Record<number, WeatherInfo> = {
  [-1]: { key: "", Icon: Cloud },
  0: { key: "Sun", Icon: Sun },
  1: { key: "MainlySun", Icon: Sun },
  2: { key: "PartlyCloudy", Icon: Cloud },
  3: { key: "Cloudy", Icon: Cloud },
  45: { key: "Fog", Icon: CloudFog },
  48: { key: "Fog", Icon: CloudFog },
  51: { key: "Drizzle", Icon: CloudDrizzle },
  53: { key: "Drizzle", Icon: CloudDrizzle },
  55: { key: "Drizzle", Icon: CloudDrizzle },
  61: { key: "Rain", Icon: CloudRain },
  63: { key: "Rain", Icon: CloudRain },
  65: { key: "Rain", Icon: CloudRain },
  71: { key: "Snow", Icon: CloudSnow },
  73: { key: "Snow", Icon: CloudSnow },
  75: { key: "Snow", Icon: CloudSnow },
  77: { key: "Snow", Icon: Snowflake },
  80: { key: "Shower", Icon: CloudRain },
  81: { key: "Shower", Icon: CloudRain },
  82: { key: "Shower", Icon: CloudRain },
  85: { key: "Snow", Icon: CloudSnow },
  86: { key: "Snow", Icon: CloudSnow },
  95: { key: "Tstorm", Icon: CloudRain },
  96: { key: "Tstorm", Icon: CloudRain },
  99: { key: "Tstorm", Icon: CloudRain },
};

function ContextPills() {
  const { t, i18n } = useTranslation();
  const [locationLabel, setLocationLabel] = useState(t("personal.location.use"));
  const [loadingLocation, setLoadingLocation] = useState(false);
  const [weatherLabel, setWeatherLabel] = useState<string>("");
  const [weatherCode, setWeatherCode] = useState<number>(-1);
  const [weatherError, setWeatherError] = useState(false);

  async function fetchWeather(lat: number, lon: number) {
    setWeatherError(false);
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code&timezone=auto`;
      const res = await fetch(url);
      const data = await res.json() as { current?: { temperature_2m?: number; weather_code?: number } };
      const temp = data.current?.temperature_2m;
      const code = data.current?.weather_code ?? -1;
      if (typeof temp === "number") {
        const info = WEATHER_BY_CODE[code] ?? WEATHER_BY_CODE[-1];
        const label = t(`personal.weather.code${info.key}`, { temp: Math.round(temp), defaultValue: `${Math.round(temp)}°` });
        const cache = `${label}|${code}`;
        window.localStorage.setItem("vandrouka.weather", cache);
        setWeatherLabel(label);
        setWeatherCode(code);
      } else {
        setWeatherError(true);
      }
    } catch {
      setWeatherError(true);
    }
  }

  useEffect(() => {
    const saved = window.localStorage.getItem("vandrouka.location.label");
    if (saved) setLocationLabel(saved);
    const savedWeather = window.localStorage.getItem("vandrouka.weather");
    if (savedWeather) {
      const parts = savedWeather.split("|");
      setWeatherLabel(parts[0]);
      setWeatherCode(Number(parts[1]) || -1);
    }
    const savedCoords = window.localStorage.getItem("vandrouka.location.coords");
    if (savedCoords) {
      const [lat, lon] = savedCoords.split("|").map(Number);
      if (Number.isFinite(lat) && Number.isFinite(lon) && !savedWeather) void fetchWeather(lat, lon);
    } else if (!savedWeather && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => {
          window.localStorage.setItem("vandrouka.location.coords", `${coords.latitude}|${coords.longitude}`);
          void fetchWeather(coords.latitude, coords.longitude);
        },
        () => { setWeatherError(true); },
        { enableHighAccuracy: false, timeout: 7000, maximumAge: 1000 * 60 * 20 },
      );
    } else if (!savedWeather) {
      setWeatherError(true);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function detectLocation() {
    if (!navigator.geolocation) {
      setLocationLabel(t("personal.location.unavailable"));
      return;
    }

    setLoadingLocation(true);
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        const { latitude, longitude } = coords;
        window.localStorage.setItem("vandrouka.location.coords", `${latitude}|${longitude}`);
        void fetchWeather(latitude, longitude);
        try {
          const response = await fetch(
            `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${latitude}&longitude=${longitude}&localityLanguage=${i18n.language}`,
          );
          const data = await response.json() as { city?: string; locality?: string; countryCode?: string };
          const city = data.city || data.locality;
          const label = city && data.countryCode ? `${city}, ${data.countryCode}` : `${latitude.toFixed(2)}, ${longitude.toFixed(2)}`;
          window.localStorage.setItem("vandrouka.location.label", label);
          setLocationLabel(label);
        } catch {
          const fallback = `${latitude.toFixed(2)}, ${longitude.toFixed(2)}`;
          window.localStorage.setItem("vandrouka.location.label", fallback);
          setLocationLabel(fallback);
        } finally {
          setLoadingLocation(false);
        }
      },
      () => {
        setLocationLabel(t("personal.location.blocked"));
        setLoadingLocation(false);
      },
      { enableHighAccuracy: false, timeout: 7000, maximumAge: 1000 * 60 * 20 },
    );
  }

  const WeatherIcon = (WEATHER_BY_CODE[weatherCode] ?? WEATHER_BY_CODE[-1]).Icon;
  const weatherPillText = weatherLabel
    ? weatherLabel
    : weatherError
      ? t("personal.weather.unavailable")
      : t("personal.weather.loading");
  return (
    <div className={styles.contextPills}>
      <span className={styles.pill}><WeatherIcon size={18} />{weatherPillText}</span>
      <button type="button" className={styles.pill} onClick={detectLocation}>
        <MapPin size={18} />{loadingLocation ? t("personal.location.detecting") : locationLabel}
      </button>
    </div>
  );
}

function TripCard({ trip, onOpen, onDelete }: { trip: TripCardModel; onOpen: (tripId: string) => void; onDelete: (tripId: string, tripName: string) => void }) {
  const { t, i18n } = useTranslation();

  return (
    <article className={styles.tripCard}>
      <div
        className={styles.tripImage}
        role="button"
        tabIndex={0}
        aria-label={t("personal.trips.openTrip", { name: trip.name })}
        onClick={() => onOpen(trip.id)}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onOpen(trip.id);
          }
        }}
      >
        <TripCardLocationSlider locations={trip.locations} fallbackImage={trip.image} />
        {trip.members.length > 0 && (
          <div className={styles.avatarStack}>
            {trip.members.slice(0, 2).map((member) => <span key={member} className={styles.avatarMini}>{initials(member)}</span>)}
            {trip.members.length > 2 && <span className={styles.avatarMore}>+{trip.members.length - 2}</span>}
          </div>
        )}
      </div>
      <ActionButton
        endpoint={ENDPOINTS.trip(trip.id)}
        className={styles.tripBodyHitArea}
        label={t("personal.trips.openTrip", { name: trip.name })}
        onClick={() => onOpen(trip.id)}
      >
        <div className={styles.tripBody}>
          <h2>{trip.name}</h2>
          <p className={styles.tripDate}><CalendarDays size={16} />{formatDateRange(trip.startDate, trip.endDate, i18n.language, t("personal.trips.datesNotSet"))}</p>
          <div className={styles.tripFooter}>
            <span className={cn(styles.status, styles[trip.status])}>{t(`personal.status.${trip.status}`)}</span>
            {trip.hasTransport && <span className={styles.transportBadge}><Globe2 size={15} /></span>}
            <button
              type="button"
              className={styles.tripDeleteBtn}
              aria-label={t("personal.trips.delete")}
              onClick={(event) => { event.stopPropagation(); onDelete(trip.id, trip.name); }}
            >
              <Trash2 size={16} />
            </button>
          </div>
        </div>
      </ActionButton>
    </article>
  );
}

function TripsView({
  tripCards,
  onOpenTrip,
  onDeleteTrip,
}: {
  tripCards: TripCardModel[];
  onOpenTrip: (tripId: string) => void;
  onDeleteTrip: (tripId: string, tripName: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <header className={styles.header}><h1>{t("personal.trips.title")}</h1><ContextPills /></header>
      <div className={styles.tripGrid}>
        <ActionButton endpoint={ENDPOINTS.newTrip} className={styles.createCard} label={t("personal.trips.createAria")}>
          <span className={styles.createIcon}><Plus size={28} /></span>
          <strong>{t("personal.trips.createTitle")}</strong>
          <span>{t("personal.trips.createText")}</span>
        </ActionButton>
        {tripCards.map((trip) => <TripCard key={trip.id} trip={trip} onOpen={onOpenTrip} onDelete={onDeleteTrip} />)}
        {!tripCards.length && (
          <p className={styles.emptyState}>{t("personal.trips.empty")}</p>
        )}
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
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [inviteLink, setInviteLink] = useState("");
  const [copyStatus, setCopyStatus] = useState("");
  const [isCreatingLink, setIsCreatingLink] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setIsCreatingLink(true);
      try {
        const link = await onCreateInviteLink();
        if (!cancelled) setInviteLink(link);
      } catch {
        // ignore — user can retry by clicking
      }
      if (!cancelled) setIsCreatingLink(false);
    })();
    return () => { cancelled = true; };
  }, [onCreateInviteLink]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const displayName = name.trim() || email.split("@")[0] || t("personal.friends.fallbackName");
    onAdd({
      id: `friend-${Date.now()}`,
      name: displayName,
      email: email.trim(),
      note: t("personal.friends.invitePending"),
      shared: 0,
      avatar: initials(displayName) || t("personal.friends.initialsFallback"),
      away: true,
    });
    onClose();
  }

  async function copyInviteLink() {
    if (isCreatingLink) return;
    let link = inviteLink;
    if (!link) {
      setIsCreatingLink(true);
      try {
        link = await onCreateInviteLink();
        setInviteLink(link);
      } catch {
        setIsCreatingLink(false);
        return;
      }
      setIsCreatingLink(false);
    }
    try {
      await navigator.clipboard.writeText(link);
      setCopyStatus(t("personal.friends.linkCopied"));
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
      setCopyStatus(t("personal.friends.linkCopied"));
    }
  }

  return (
    <div className={styles.modalBackdrop} role="presentation" onMouseDown={onClose}>
      <form className={styles.modalCard} onSubmit={submit} onMouseDown={(event) => event.stopPropagation()}>
        <div className={styles.modalHeader}>
          <h2>{t("personal.friends.addTravelBuddy")}</h2>
          <button type="button" onClick={onClose} aria-label={t("common.close")}><X size={18} /></button>
        </div>
        <div className={styles.inviteLinkBox}>
          <span>{t("personal.friends.inviteLink")}</span>
          <p>{t("personal.friends.inviteLinkDesc", { name: inviter.name })}</p>
          <button type="button" className={styles.copyInviteBtn} onClick={copyInviteLink} disabled={isCreatingLink}>
            {isCreatingLink ? (
              <><Loader2 size={16} className={styles.linkSpinner} /> {t("personal.friends.linkCreating")}</>
            ) : (
              <>{t("personal.friends.copyInviteLink")}</>
            )}
          </button>
          {isCreatingLink && <small className={styles.linkHint}>{t("personal.friends.linkCreatingHint")}</small>}
          {inviteLink && <code>{inviteLink}</code>}
          {copyStatus && <small role="status">{copyStatus}</small>}
        </div>
        <label>{t("profileScreen.fields.name")}<input value={name} onChange={(event) => setName(event.target.value)} placeholder={t("personal.friends.namePlaceholder")} /></label>
        <label>{t("profileScreen.fields.email")}<input required type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder={t("personal.friends.emailPlaceholder")} /></label>
        <button type="submit" className={styles.modalPrimary}><Mail size={18} />{t("personal.friends.sendInvite")}</button>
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
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const normalizedQuery = query.trim().toLowerCase();
  const filtered = normalizedQuery
    ? friends.filter((friend) => `${friend.name} ${friend.email} ${friend.note}`.toLowerCase().includes(normalizedQuery))
    : friends;

  return (
    <>
      <header className={styles.header}><h1>{t("personal.friends.title")}</h1><ContextPills /></header>
      {inviteStatus && <p className={styles.inviteStatus} role="status">{inviteStatus}</p>}
      <div className={styles.friendsToolbar}>
        <label className={styles.searchBox}><Search size={20} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("personal.friends.searchPlaceholder")} /></label>
        <button type="button" className={styles.addFriendBtn} onClick={onOpenAdd}><UsersRound size={18} /> {t("personal.friends.addFriend")}</button>
      </div>
      <h2 className={styles.sectionTitle}>{t("personal.friends.travelBuddies")} <span>{friends.length}</span></h2>
      <div className={styles.friendGrid}>
        {filtered.map((friend) => (
          <article key={friend.id} className={styles.friendCard}>
            <span className={styles.friendAvatar}>{friend.avatar}<i className={cn(friend.online && styles.online, friend.away && styles.away)} /></span>
            <div>
              <strong>{friend.name}</strong>
              <p>{friend.note}</p>
              <span className={styles.sharedBadge}>{t("personal.friends.shared", { count: friend.shared })}</span>
            </div>
            <button type="button" className={styles.removeFriend} onClick={() => onRemove(friend.id)}><Trash2 size={14} />{t("common.remove")}</button>
          </article>
        ))}
        {!filtered.length && (
          <p className={styles.emptyState}>
            {friends.length ? t("personal.friends.noMatch", { query }) : t("personal.friends.empty")}
          </p>
        )}
      </div>
    </>
  );
}

function NewsView({
  articles,
  activeArticle,
  onOpenArticle,
  onBack,
}: {
  articles: NewsItem[];
  activeArticle: NewsItem | null;
  onOpenArticle: (article: NewsItem) => void;
  onBack: () => void;
}) {
  const { t } = useTranslation();
  if (activeArticle) {
    return (
      <article className={styles.articlePage}>
        <button type="button" className={styles.backButton} onClick={onBack}><ArrowLeft size={18} />{t("personal.news.back")}</button>
        <div className={styles.articleHero} style={{ backgroundImage: `linear-gradient(0deg, rgba(0,0,0,.58), rgba(0,0,0,.12)), url("${activeArticle.image}")` }}>
          <span>{activeArticle.tag}</span>
          <h1>{activeArticle.title}</h1>
          <p><Clock3 size={16} />{activeArticle.time}</p>
        </div>
        <div className={styles.articleBody}>
          {(activeArticle.body ?? []).map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
        </div>
      </article>
    );
  }

  return (
    <>
      <header className={styles.header}><h1>{t("personal.news.title")}</h1><ContextPills /></header>
      {!articles.length ? (
        <p className={styles.emptyState}>{t("personal.news.empty")}</p>
      ) : (
        <>
      <button type="button" className={styles.featuredNews} onClick={() => articles[0] && onOpenArticle(articles[0])}>
        <div>
          <span>{t("personal.news.featured")}</span>
          <h2>{articles[0]?.title ?? t("personal.news.fallbackTitle")}</h2>
          <p>{articles[0]?.desc ?? t("personal.news.fallbackDesc")}</p>
        </div>
      </button>
      <h2 className={styles.latestTitle}>{t("personal.news.latest")}</h2>
      <div className={styles.newsGrid}>
        {articles.map((item) => (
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
      )}
    </>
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
  const { t } = useTranslation();
  const pathname = usePathname();
  const locale = getLocaleFromPath(pathname ?? "") ?? DEFAULT_LOCALE;
  const hrefFor = useCallback((path: string) => withLocale(path, locale), [locale]);
  const view = useMemo(
    () => personalViewFromPath(pathname ?? "/", initialView),
    [pathname, initialView],
  );
  const trips = useTripsStore((s) => s.trips);
  const setActiveTrip = useTripsStore((s) => s.setActiveTrip);
  const deleteTrip = useTripsStore((s) => s.deleteTrip);
  const listedTrips = useMemo(() => getListedTrips(trips), [trips]);
  const { user } = useAuthStore();
  const profile = useProfileStore((state) => state.profile);
  const loadRemoteProfile = useProfileStore((state) => state.loadRemoteProfile);
  const { tier } = useSubscriptionStore();
  const tierInfo = TIER_FEATURES[tier] ?? TIER_FEATURES[SubscriptionTier.FREE];
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const dropdownWrapRef = useRef<HTMLDivElement | null>(null);
  const mobileControlsRef = useRef<HTMLDivElement | null>(null);
  const profileWrapRef = useRef<HTMLDivElement | null>(null);
  const friends = useFriendsStore((state) => state.friends);
  const addFriend = useFriendsStore((state) => state.addFriend);
  const removeFriend = useFriendsStore((state) => state.removeFriend);
  const createInviteLink = useFriendsStore((state) => state.createInviteLink);
  const acceptInvite = useFriendsStore((state) => state.acceptInvite);
  const loadRemoteFriends = useFriendsStore((state) => state.loadRemoteFriends);
  const newsArticles = useNewsStore((state) => state.articles);
  const loadRemoteNews = useNewsStore((state) => state.loadRemoteNews);
  const fetchArticle = useNewsStore((state) => state.fetchArticle);
   const [friendModalOpen, setFriendModalOpen] = useState(false);
   const [inviteStatus, setInviteStatus] = useState("");
   const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
   const [deleteConfirmTrip, setDeleteConfirmTrip] = useState<{ id: string; name: string } | null>(null);
   const newsItems = newsArticles;
  const [activeArticle, setActiveArticle] = useState<NewsItem | null>(
    initialArticleId ? newsItems.find((article) => article.id === initialArticleId) ?? null : null,
  );

  const tripCards = useMemo<TripCardModel[]>(() => {
    return listedTrips.slice(0, 6).map((trip, index) => {
      const locations = getTripCardLocationSlides(trip, locale);
      return {
        id: trip.id,
        name: trip.name || t("personal.trips.untitled"),
        startDate: trip.startDate,
        endDate: trip.endDate,
        status: statusForTrip(trip),
        image: tripImage(index),
        locations,
        members: (trip.members ?? []).map((member) => member.name).filter(Boolean),
        hasTransport: Boolean(trip.route?.points?.length),
      };
    });
  }, [listedTrips, locale, t]);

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
    if (!dropdownOpen) return;

    function closeOnOutsideClick(event: MouseEvent) {
      const target = event.target as Node;
      if (
        !dropdownWrapRef.current?.contains(target) &&
        !mobileControlsRef.current?.contains(target)
      ) {
        setDropdownOpen(false);
      }
    }

    document.addEventListener("mousedown", closeOnOutsideClick);
    return () => document.removeEventListener("mousedown", closeOnOutsideClick);
  }, [dropdownOpen]);

  useEffect(() => {
    void loadRemoteProfile();
  }, [loadRemoteProfile]);

  useEffect(() => {
    void loadRemoteFriends();
  }, [loadRemoteFriends]);

  useEffect(() => {
    void loadRemoteNews();
  }, [loadRemoteNews]);

  useEffect(() => {
    const articleId = articleIdFromPath(pathname ?? "/") ?? initialArticleId ?? null;
    if (!articleId) {
      setActiveArticle(null);
      return;
    }
    const cached = newsItems.find((article) => article.id === articleId);
    if (cached) {
      setActiveArticle(cached);
      return;
    }
    void fetchArticle(articleId).then((article) => {
      if (article) setActiveArticle(article);
    });
  }, [pathname, initialArticleId, fetchArticle, newsItems]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const invite = params.get("invite");
    if (!invite) return;

    void acceptInvite(invite).then((result) => {
      const friendly =
        result.message ||
        (result.ok
          ? result.code === "already"
            ? t("personal.friends.alreadyFriends", { name: result.friend.name })
            : result.code === "added"
              ? t("personal.friends.friendAdded", { name: result.friend.name })
              : ""
          : result.code === "expired"
            ? t("personal.friends.inviteInvalidOrExpired")
            : t("personal.friends.inviteInvalid"));
      setInviteStatus(friendly);
      params.delete("invite");
      const cleanSearch = params.toString();
      const cleanPath = stripLocaleFromPath(window.location.pathname).replace(/\/$/, "") || "/";
      const localizedPath = withLocale(
        `${cleanPath}${cleanSearch ? `?${cleanSearch}` : ""}`,
        getLocaleFromPath(window.location.pathname) ?? DEFAULT_LOCALE,
      );
      router.replace(localizedPath);
    });
  }, [acceptInvite, router]);

  async function makeFriendInviteLink() {
    const invite = await createInviteLink(window.location.origin, {
      name: profile.name || user?.name || t("personal.profile.traveler"),
      email: profile.email || user?.email || "traveler@vandrouka.local",
      avatar: initials(profile.name || user?.name || t("personal.profile.traveler")) || t("personal.profile.initialsFallback"),
    });
    return invite.url;
  }

  function openTrip(tripId: string) {
    setActiveTrip(tripId);
    router.push(hrefFor(ENDPOINTS.trip(tripId)));
  }

  function confirmDeleteTrip(tripId: string, tripName: string) {
    setDeleteConfirmTrip({ id: tripId, name: tripName });
    setDeleteConfirmOpen(true);
  }

  async function handleDeleteConfirm() {
    if (!deleteConfirmTrip) return;
    await deleteTrip(deleteConfirmTrip.id);
    setDeleteConfirmOpen(false);
    setDeleteConfirmTrip(null);
  }

  function switchView(next: View) {
    setActiveArticle(null);
    router.push(
      hrefFor(next === "trips" ? ENDPOINTS.trips : next === "news" ? ENDPOINTS.news : ENDPOINTS.friends),
    );
  }

  function openArticle(article: NewsItem) {
    setActiveArticle(article);
    router.push(hrefFor(ENDPOINTS.article(article.id)));
  }

  function backToNews() {
    setActiveArticle(null);
    router.push(hrefFor(ENDPOINTS.news));
  }

  return (
    <main className={styles.page}>
      <div className={styles.chrome}>
        <header className={styles.mobileHeader}>
          <button type="button" className={styles.mobileBrand} onClick={() => router.push(hrefFor(ENDPOINTS.trips))}>Vandrouka</button>
          <button type="button" aria-label={t("notifications.title")} className={styles.mobileIcon}><Bell size={22} /></button>
        </header>
        <aside className={styles.sidebar}>
          <div className={styles.sidebarTop}>
            <button type="button" className={styles.brand} onClick={() => router.push(hrefFor(ENDPOINTS.trips))}>
              <strong>Vandrouka</strong><span>{t("publicLayout.tagline")}</span>
            </button>
            <div className={styles.dropdownWrap} ref={dropdownWrapRef}>
              <button
                type="button"
                data-control="trip-filter"
                className={cn(styles.filterSelect, dropdownOpen && styles.open)}
                aria-haspopup="listbox"
                aria-expanded={dropdownOpen}
                onClick={() => setDropdownOpen((v) => !v)}
              >
                <span>{t("personal.trips.all")}</span><span className={styles.chevrons}>⌄</span>
              </button>
              {dropdownOpen && (
                <div className={styles.dropdownMenu} role="listbox" aria-label={t("personal.trips.all")}>
                  {tripCards.map((trip) => (
                    <button key={trip.id} type="button" role="option" onClick={() => { setDropdownOpen(false); openTrip(trip.id); }}>
                      {trip.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <ActionButton endpoint={ENDPOINTS.newTrip} className={styles.newTripButton} label={t("personal.trips.createAria")} onClick={() => router.push(hrefFor(ENDPOINTS.newTrip))}><Plus size={19} /><span>{t("personal.trips.new")}</span></ActionButton>
            <nav className={styles.nav}>
              <button type="button" data-view="news" data-endpoint={ENDPOINTS.news} className={cn(styles.navItem, view === "news" && styles.active)} onClick={() => switchView("news")}><Newspaper size={18} /><span>{t("personal.news.title")}</span></button>
              <button type="button" data-view="trips" data-endpoint={ENDPOINTS.trips} className={cn(styles.navItem, view === "trips" && styles.active)} onClick={() => switchView("trips")}><Compass size={18} /><span>{t("personal.trips.title")}</span></button>
              <button type="button" data-view="friends" data-endpoint={ENDPOINTS.friends} className={cn(styles.navItem, view === "friends" && styles.active)} onClick={() => switchView("friends")}><UsersRound size={19} /><span>{t("personal.friends.title")}</span></button>
            </nav>
          </div>
          <div className={styles.sidebarBottom}>
            <ActionButton endpoint={ENDPOINTS.plan} className={styles.planCard} label={t("personal.plan.openSettings")} onClick={() => router.push(hrefFor(ENDPOINTS.plan))}>
              <span className={styles.planTop}><span>{t("subscription.yourPlan")}</span><strong>{tierInfo.price} €</strong></span>
              <strong className={styles.planName}>{subscriptionTierName(t, tier)}</strong>
              <span className={styles.upgradeText}>{t("personal.plan.upgrade")} {"->"}</span>
            </ActionButton>
            <div className={styles.profileWrap} ref={profileWrapRef}>
              {profileOpen && (
                <div className={styles.profileDropup}>
                  <button type="button" data-endpoint={ENDPOINTS.profile} onClick={() => router.push(hrefFor(ENDPOINTS.profile))}><UserRound size={16} />{t("personal.profile.view")}</button>
                  <button type="button" data-endpoint={ENDPOINTS.plan} onClick={() => router.push(hrefFor(ENDPOINTS.plan))}><Globe2 size={16} />{t("profileScreen.nav.billing")}</button>
                  <button type="button" data-endpoint={ENDPOINTS.friends} onClick={() => switchView("friends")}><UsersRound size={16} />{t("personal.friends.title")}</button>
                  <button type="button" data-endpoint={ENDPOINTS.support} onClick={() => router.push(hrefFor(ENDPOINTS.support))}><MessageCircle size={16} />{t("personal.profile.helpCenter")}</button>
                </div>
              )}
              <button
                type="button"
                className={cn(styles.profileChip, profileOpen && styles.profileChipOpen)}
                aria-expanded={profileOpen}
                aria-haspopup="menu"
                onClick={() => setProfileOpen((value) => !value)}
              >
                <span className={styles.profileAvatar}>{initials(profile.name || user?.name || t("personal.profile.traveler")) || t("personal.profile.initialsFallback")}</span>
                <span><strong>{profile.name || user?.name || t("personal.profile.yourProfile")}</strong><small>{t("personal.profile.view")}</small></span>
              </button>
            </div>
          </div>
        </aside>
        <section className={styles.content}>
          <div className={styles.mobileControls} ref={mobileControlsRef}>
            <button
              type="button"
              data-control="mobile-trip-filter"
              className={styles.mobileFilter}
              aria-haspopup="listbox"
              aria-expanded={dropdownOpen}
              onClick={() => setDropdownOpen((value) => !value)}
            >
              {t("personal.trips.all")} <span>⌄</span>
            </button>
            <button type="button" className={styles.mobileNewTrip} onClick={() => router.push(hrefFor(ENDPOINTS.newTrip))}><Plus size={18} />{t("personal.trips.new")}</button>
            {dropdownOpen && (
              <div className={styles.mobileDropdown} role="listbox" aria-label={t("personal.trips.all")}>
                {tripCards.map((trip) => (
                  <button key={trip.id} type="button" role="option" onClick={() => { setDropdownOpen(false); openTrip(trip.id); }}>
                    {trip.name}
                  </button>
                ))}
              </div>
            )}
          </div>
          {view === "trips" && <TripsView tripCards={tripCards} onOpenTrip={openTrip} onDeleteTrip={confirmDeleteTrip} />}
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
              articles={newsItems}
              activeArticle={activeArticle}
              onOpenArticle={openArticle}
              onBack={backToNews}
            />
          )}
        </section>
        <DashboardAlesyaWidget view={view} />
        {friendModalOpen && (
          <AddFriendModal
            onClose={() => setFriendModalOpen(false)}
            onAdd={addFriend}
            onCreateInviteLink={makeFriendInviteLink}
            inviter={{ name: profile.name || user?.name || t("personal.profile.traveler"), email: profile.email || user?.email || "traveler@vandrouka.local" }}
          />
        )}
        {deleteConfirmOpen && deleteConfirmTrip && (
          <div className={styles.modalBackdrop} role="presentation" onMouseDown={() => setDeleteConfirmOpen(false)}>
            <div className={styles.deleteConfirmCard} onMouseDown={(e) => e.stopPropagation()}>
              <h2>{t("personal.trips.deleteConfirm")}</h2>
              <p>{t("personal.trips.deleteConfirmText", { name: deleteConfirmTrip.name })}</p>
              <div className={styles.deleteConfirmActions}>
                <button type="button" className={styles.deleteCancelBtn} onClick={() => setDeleteConfirmOpen(false)}>{t("personal.trips.cancel")}</button>
                <button type="button" className={styles.deleteBtn} onClick={handleDeleteConfirm}>{t("personal.trips.deleteConfirmBtn")}</button>
              </div>
            </div>
          </div>
        )}
        <nav className={styles.mobileBottomNav}>
          <button type="button" className={view === "news" ? styles.active : undefined} onClick={() => switchView("news")}><Newspaper size={22} /><span>{t("personal.news.title")}</span></button>
          <button type="button" className={view === "trips" ? styles.active : undefined} onClick={() => switchView("trips")}><Compass size={22} /><span>{t("personal.trips.title")}</span></button>
          <button type="button" className={view === "friends" ? styles.active : undefined} onClick={() => switchView("friends")}><UsersRound size={22} /><span>{t("personal.friends.title")}</span></button>
          <button type="button" onClick={() => router.push(hrefFor(ENDPOINTS.profile))}><UserRound size={22} /><span>{t("personal.profile.short")}</span></button>
        </nav>
      </div>
    </main>
  );
}
