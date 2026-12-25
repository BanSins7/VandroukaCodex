"use client";

import {
  ArrowLeft,
  Bell,
  CalendarDays,
  Clock3,
  Compass,
  Globe2,
  Loader2,
  Mail,
  MessageCircle,
  Newspaper,
  Plus,
  Search,
  Trash2,
  UserRound,
  UsersRound,
  X,
} from "lucide-react";
import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import { ApiError } from "@/lib/apiClient";
import { DEFAULT_LOCALE, getLocaleFromPath, stripLocaleFromPath, withLocale } from "@/i18n/locales";
import { withMessages } from "@/i18n/withMessages";
import { localizeArticle } from "@/i18n/publicContent";
import { articles as landingArticles, type Article, type ArticleContentBlock } from "@/landing/data/articles";
import { useAuthStore } from "@/store/authStore";
import { type FriendModel, type FriendRequest, useFriendsStore } from "@/store/friendsStore";
import { useProfileStore } from "@/store/profileStore";
import { useSubscriptionStore } from "@/store/subscriptionStore";
import { useTripsStore, type Trip } from "@/store/tripsStore";
import { getListedTrips } from "@/lib/tripList";
import { subscriptionTierName } from "@/lib/subscriptionI18n";
import { toDateInputValue } from "@/lib/dateUtils";
import { Avatar } from "@/components/ui/Avatar";
import { NotificationCenter } from "@/components/NotificationCenter";
import { useAccessibleOverlay } from "@/hooks/useAccessibleOverlay";
import styles from "./PersonalSessionPage.module.scss";

type View = "trips" | "news" | "friends";
type TripStatus = "planned" | "in-progress" | "completed";

interface TripCardModel {
  id: string;
  name: string;
  startDate?: string;
  endDate?: string;
  status: TripStatus;
  members: Array<{ id: string; name: string }>;
}


interface NewsItem {
  id: string;
  tag: string;
  title: string;
  desc: string;
  image: string;
  content: ArticleContentBlock[];
}

function articleToNewsItem(article: Article): NewsItem {
  const desc =
    article.content.find((block) => block.type === "paragraph" && block.text?.trim())?.text?.trim()
    ?? "";

  return {
    id: article.id,
    tag: article.tag,
    title: article.title,
    desc,
    image: article.image,
    content: article.content,
  };
}

function renderNewsArticleBlock(block: ArticleContentBlock, index: number) {
  if (block.type === "paragraph") {
    return <p key={index} className={styles.articleParagraph}>{block.text}</p>;
  }

  if (block.type === "header") {
    return <h2 key={index} className={styles.articleSectionTitle}>{block.text}</h2>;
  }

  if (block.type === "list" && block.items) {
    return (
      <ul key={index} className={styles.articleList}>
        {block.items.map((item, itemIndex) => <li key={`${index}-${itemIndex}`}>{item}</li>)}
      </ul>
    );
  }

  if (block.type === "image" && block.src) {
    return (
      <figure key={index} className={styles.articleInlineImage}>
        <img
          src={block.src}
          alt={block.alt || ""}
          className={block.imagePosition || undefined}
          loading="lazy"
        />
      </figure>
    );
  }

  return null;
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
  // Trip dates are PostgreSQL DATE values (calendar dates), not instants in time.
  // Comparing YYYY-MM-DD keys prevents a participant's browser timezone from
  // shifting the trip by one day (for example Oct 02 -> Oct 01 in UTC- timezones).
  const today = toDateInputValue(new Date());
  const start = toDateInputValue(trip.startDate);
  const end = toDateInputValue(trip.endDate);
  if (end && end < today) return "completed";
  if (start && start <= today && (!end || today <= end)) return "in-progress";
  return "planned";
}

function calendarDate(value: string): Date | null {
  const key = toDateInputValue(value);
  if (!key) return null;
  const [year, month, day] = key.split("-").map(Number);
  const date = new Date(year, month - 1, day, 12, 0, 0, 0);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatDateRange(startDate: string | undefined, endDate: string | undefined, locale: string, emptyLabel: string) {
  if (!startDate && !endDate) return emptyLabel;
  const format = (value: string) => {
    const date = calendarDate(value);
    return date
      ? new Intl.DateTimeFormat(locale, { month: "short", day: "2-digit" }).format(date)
      : value;
  };
  if (startDate && endDate) return `${format(startDate)} - ${format(endDate)}`;
  return format(startDate ?? endDate!);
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

function TripCard({ trip, onOpen, onDelete }: { trip: TripCardModel; onOpen: (tripId: string) => void; onDelete: (tripId: string, tripName: string) => void }) {
  const { t, i18n } = useTranslation();

  return (
    <article className={styles.tripCard}>
      <ActionButton
        endpoint={ENDPOINTS.trip(trip.id)}
        className={styles.tripBodyHitArea}
        label={t("personal.trips.openTrip", { name: trip.name })}
        onClick={() => onOpen(trip.id)}
      >
        <div className={styles.tripBody}>
          <div className={styles.tripTitleRow}>
            <h2 title={trip.name}>{trip.name}</h2>
            {trip.members.length > 0 && (
              <div className={styles.avatarStack}>
                {trip.members.slice(0, 2).map((member) => <span key={member.id} className={styles.avatarMini}>{initials(member.name)}</span>)}
                {trip.members.length > 2 && <span className={styles.avatarMore}>+{trip.members.length - 2}</span>}
              </div>
            )}
          </div>
          <p className={styles.tripDate}><CalendarDays size={16} />{formatDateRange(trip.startDate, trip.endDate, i18n.language, t("personal.trips.datesNotSet"))}</p>
          <div className={styles.tripFooter}>
            <span className={cn(styles.status, styles[trip.status])}>{t(`personal.status.${trip.status}`)}</span>
          </div>
        </div>
      </ActionButton>
      <button
        type="button"
        className={styles.tripDeleteBtn}
        aria-label={t("personal.trips.delete")}
        onClick={() => onDelete(trip.id, trip.name)}
      >
        <Trash2 size={16} />
      </button>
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
      <header className={styles.header}><h1>{t("personal.trips.title")}</h1></header>
      <div className={styles.tripGrid}>
        <ActionButton endpoint={ENDPOINTS.newTrip} className={styles.createCard} label={t("personal.trips.createAria")}>
          <span className={styles.createIcon}><Plus size={28} /></span>
          <strong>{t("personal.trips.createTitle")}</strong>
          <span>{t("personal.trips.createText")}</span>
        </ActionButton>
        {tripCards.map((trip) => <TripCard key={trip.id} trip={trip} onOpen={onOpenTrip} onDelete={onDeleteTrip} />)}
      </div>
    </>
  );
}

function AddFriendModal({
  onClose,
  onSendRequest,
  onCreateInviteLink,
  inviter,
}: {
  onClose: () => void;
  onSendRequest: (email: string) => Promise<void>;
  onCreateInviteLink: () => Promise<string>;
  inviter: { name: string; email: string };
}) {
  const { t } = useTranslation();
  const [email, setEmail] = useState("");
  const [inviteLink, setInviteLink] = useState("");
  const [copyStatus, setCopyStatus] = useState("");
  const [requestStatus, setRequestStatus] = useState("");
  const [isCreatingLink, setIsCreatingLink] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const friendDialogRef = useRef<HTMLFormElement>(null);
  useAccessibleOverlay({ open: true, containerRef: friendDialogRef, onClose });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalized = email.trim().toLowerCase();
    if (!normalized) return;
    setIsSending(true);
    setRequestStatus("");
    try {
      await onSendRequest(normalized);
      onClose();
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        setRequestStatus(t("personal.friends.userNotFound"));
      } else if (error instanceof ApiError && error.status === 409) {
        setRequestStatus(t("personal.friends.alreadyFriendsShort"));
      } else {
        setRequestStatus(t("personal.friends.requestFailed"));
      }
    } finally {
      setIsSending(false);
    }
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
      <form ref={friendDialogRef} role="dialog" aria-modal="true" aria-label={t("personal.friends.addTravelBuddy")} tabIndex={-1} className={styles.modalCard} onSubmit={submit} onMouseDown={(event) => event.stopPropagation()}>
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
          {inviteLink && <code>{inviteLink}</code>}
          {copyStatus && <small role="status">{copyStatus}</small>}
        </div>
        <label>{t("profileScreen.fields.email")}<input required type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder={t("personal.friends.emailPlaceholder")} /></label>
        {requestStatus && <small className={styles.formError} role="alert">{requestStatus}</small>}
        <button type="submit" className={styles.modalPrimary} disabled={isSending}>
          {isSending ? <Loader2 size={18} className={styles.linkSpinner} /> : <Mail size={18} />}
          {t("personal.friends.sendRequest")}
        </button>
      </form>
    </div>
  );
}

function FriendsView({
  friends,
  incomingRequests,
  onAcceptRequest,
  onDeclineRequest,
  onOpenAdd,
  inviteStatus,
}: {
  friends: FriendModel[];
  incomingRequests: FriendRequest[];
  onAcceptRequest: (token: string) => Promise<FriendModel | null>;
  onDeclineRequest: (token: string) => Promise<void>;
  onOpenAdd: () => void;
  inviteStatus?: string;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const [requestBusy, setRequestBusy] = useState<string | null>(null);
  const normalizedQuery = query.trim().toLowerCase();
  const filtered = normalizedQuery
    ? friends.filter((friend) => `${friend.name} ${friend.email}`.toLowerCase().includes(normalizedQuery))
    : friends;

  async function acceptRequest(token: string) {
    setRequestBusy(token);
    try { await onAcceptRequest(token); } finally { setRequestBusy(null); }
  }

  async function declineRequest(token: string) {
    setRequestBusy(token);
    try { await onDeclineRequest(token); } finally { setRequestBusy(null); }
  }

  return (
    <>
      <header className={styles.header}><h1>{t("personal.friends.title")}</h1></header>
      {inviteStatus && <p className={styles.inviteStatus} role="status">{inviteStatus}</p>}
      <div className={styles.friendsToolbar}>
        <label className={styles.searchBox}><Search size={20} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("personal.friends.searchPlaceholder")} /></label>
        <button type="button" className={styles.addFriendBtn} onClick={onOpenAdd}><UsersRound size={18} /> {t("personal.friends.addFriend")}</button>
      </div>

      {incomingRequests.length > 0 && (
        <>
          <h2 className={styles.sectionTitle}>{t("personal.friends.requestsTitle")} <span>{incomingRequests.length}</span></h2>
          <div className={cn(styles.friendGrid, styles.requestGrid)}>
            {incomingRequests.map((request) => (
              <article key={request.token} className={cn(styles.friendCard, styles.requestCard)}>
                <span className={styles.friendAvatar}>
                  <Avatar src={request.inviterAvatar} name={request.inviterName} alt={request.inviterName} size="xl" className={styles.friendAvatarImage} />
                </span>
                <div className={styles.friendDetails}>
                  <strong>{request.inviterName}</strong>
                  <p>{request.inviterEmail}</p>
                </div>
                <div className={styles.requestActions}>
                  <button type="button" onClick={() => void acceptRequest(request.token)} disabled={requestBusy === request.token}>{t("personal.friends.acceptRequest")}</button>
                  <button type="button" onClick={() => void declineRequest(request.token)} disabled={requestBusy === request.token}>{t("personal.friends.declineRequest")}</button>
                </div>
              </article>
            ))}
          </div>
        </>
      )}

      <h2 className={styles.sectionTitle}>{t("personal.friends.travelBuddies")} <span>{friends.length}</span></h2>
      <div className={styles.friendGrid}>
        {filtered.map((friend) => (
          <article key={friend.id} className={styles.friendCard}>
            <span className={styles.friendAvatar}>
              <Avatar
                src={friend.avatar}
                name={friend.name}
                alt={friend.name}
                size="xl"
                className={styles.friendAvatarImage}
              />
              <i className={cn(friend.online && styles.online, friend.away && styles.away)} />
            </span>
            <div className={styles.friendDetails}>
              <strong>{friend.name}</strong>
              <span className={styles.sharedBadge}>{t("personal.friends.shared", { count: friend.shared })}</span>
            </div>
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
        <button type="button" className={styles.backButton} onClick={onBack}>
          <ArrowLeft size={18} />
          {t("personal.news.back")}
        </button>

        <div
          className={styles.articleHero}
          style={{
            backgroundImage: `linear-gradient(0deg, rgba(0,0,0,.58), rgba(0,0,0,.12)), url("${activeArticle.image}")`,
          }}
        >
          <span>{activeArticle.tag}</span>
          <h1>{activeArticle.title}</h1>
        </div>

        <div className={styles.articleBody}>
          {(activeArticle.content ?? []).map(renderNewsArticleBlock)}
        </div>
      </article>
    );
  }

  const featuredArticle = articles[0] ?? null;
  const latestArticles = featuredArticle ? articles.slice(1) : [];

  return (
    <>
      <header className={styles.header}>
        <h1>{t("personal.news.title")}</h1>
      </header>

      {!featuredArticle ? (
        <p className={styles.emptyState}>{t("personal.news.empty")}</p>
      ) : (
        <>
          <button
            type="button"
            className={styles.featuredNews}
            style={{
              backgroundImage: `linear-gradient(0deg, rgba(0,0,0,.58), rgba(0,0,0,.08)), url("${featuredArticle.image}")`,
            }}
            onClick={() => onOpenArticle(featuredArticle)}
          >
            <div>
              <span>{t("personal.news.featured")}</span>
              <h2>{featuredArticle.title}</h2>
              <p>{featuredArticle.desc}</p>
            </div>
          </button>

          {latestArticles.length > 0 && (
            <>
              <h2 className={styles.latestTitle}>{t("personal.news.latest")}</h2>
              <div className={styles.newsGrid}>
                {latestArticles.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={styles.newsCard}
                    onClick={() => onOpenArticle(item)}
                  >
                    <div
                      className={styles.newsImage}
                      style={{
                        backgroundImage: `linear-gradient(135deg, rgba(116,69,109,.22), rgba(255,255,255,.1)), url("${item.image}")`,
                      }}
                    >
                      <span>{item.tag}</span>
                    </div>
                    <div className={styles.newsBody}>
                      <h3>{item.title}</h3>
                      <p>{item.desc}</p>
                    </div>
                  </button>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </>
  );
}

function PersonalSessionPageView({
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
  const [profileOpen, setProfileOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [reminderUnreadCount, setReminderUnreadCount] = useState(0);
  const profileWrapRef = useRef<HTMLDivElement | null>(null);
  const friends = useFriendsStore((state) => state.friends);
  const incomingRequests = useFriendsStore((state) => state.incomingRequests);
  const sendFriendRequest = useFriendsStore((state) => state.sendFriendRequest);
  const acceptFriendRequest = useFriendsStore((state) => state.acceptFriendRequest);
  const declineFriendRequest = useFriendsStore((state) => state.declineFriendRequest);
  const createInviteLink = useFriendsStore((state) => state.createInviteLink);
  const previewInvite = useFriendsStore((state) => state.previewInvite);
  const acceptInvite = useFriendsStore((state) => state.acceptInvite);
  const declineInvite = useFriendsStore((state) => state.declineInvite);
  const loadRemoteFriends = useFriendsStore((state) => state.loadRemoteFriends);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
   const [friendModalOpen, setFriendModalOpen] = useState(false);
   const [inviteStatus, setInviteStatus] = useState("");
   const [linkInviteRequest, setLinkInviteRequest] = useState<FriendRequest | null>(null);
   const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const deleteDialogRef = useRef<HTMLDivElement>(null);
   const [deleteConfirmTrip, setDeleteConfirmTrip] = useState<{ id: string; name: string; isOwner: boolean } | null>(null);
   const [deleteAcknowledged, setDeleteAcknowledged] = useState(false);
  const newsItems = useMemo(
    () => landingArticles
      .map((article) => localizeArticle(article, locale))
      .map(articleToNewsItem),
    [locale],
  );
  const [activeArticle, setActiveArticle] = useState<NewsItem | null>(
    initialArticleId ? newsItems.find((article) => article.id === initialArticleId) ?? null : null,
  );

  const tripCards = useMemo<TripCardModel[]>(() => {
    return listedTrips.slice(0, 6).map((trip) => ({
      id: trip.id,
      name: trip.name || t("personal.trips.untitled"),
      startDate: trip.startDate,
      endDate: trip.endDate,
      status: statusForTrip(trip),
      members: (trip.members ?? [])
        .filter((member) => Boolean(member.name))
        .map(({ id, name }) => ({ id, name })),
    }));
  }, [listedTrips, t]);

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

  // A visitor without a session is on the way to the sign-in page: there is nothing to load.
  useEffect(() => {
    if (isAuthenticated) void loadRemoteProfile();
  }, [isAuthenticated, loadRemoteProfile]);

  useEffect(() => {
    if (isAuthenticated) void loadRemoteFriends();
  }, [isAuthenticated, loadRemoteFriends]);

  useEffect(() => {
    const articleId = articleIdFromPath(pathname ?? "/") ?? initialArticleId ?? null;
    if (!articleId) {
      setActiveArticle(null);
      return;
    }
    setActiveArticle(newsItems.find((article) => article.id === articleId) ?? null);
  }, [pathname, initialArticleId, newsItems]);

  const clearFriendInviteQuery = useCallback(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    params.delete("invite");
    const cleanSearch = params.toString();
    const cleanPath = stripLocaleFromPath(window.location.pathname).replace(/\/$/, "") || "/";
    router.replace(withLocale(
      `${cleanPath}${cleanSearch ? `?${cleanSearch}` : ""}`,
      getLocaleFromPath(window.location.pathname) ?? DEFAULT_LOCALE,
    ));
  }, [router]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const invite = params.get("invite");
    if (!invite) {
      setLinkInviteRequest(null);
      return;
    }

    // Opening a friend link only previews the request. Friendship is created
    // strictly after the recipient presses Accept in the Friends tab.
    void previewInvite(invite).then((request) => {
      if (request) {
        setLinkInviteRequest(request);
        setInviteStatus("");
        return;
      }
      setLinkInviteRequest(null);
      setInviteStatus(t("personal.friends.inviteInvalidOrExpired"));
      clearFriendInviteQuery();
    });
  }, [clearFriendInviteQuery, previewInvite, t]);

  const visibleFriendRequests = useMemo(() => {
    if (!linkInviteRequest) return incomingRequests;
    return [
      linkInviteRequest,
      ...incomingRequests.filter((request) => request.token !== linkInviteRequest.token),
    ];
  }, [incomingRequests, linkInviteRequest]);

  const acceptVisibleFriendRequest = useCallback(async (token: string) => {
    if (linkInviteRequest?.token !== token) return acceptFriendRequest(token);
    const result = await acceptInvite(token);
    if (!result.ok) {
      setInviteStatus(
        result.code === "expired"
          ? t("personal.friends.inviteInvalidOrExpired")
          : t("personal.friends.inviteInvalid"),
      );
      return null;
    }
    setLinkInviteRequest(null);
    setInviteStatus("");
    clearFriendInviteQuery();
    return result.friend;
  }, [acceptFriendRequest, acceptInvite, clearFriendInviteQuery, linkInviteRequest, t]);

  const declineVisibleFriendRequest = useCallback(async (token: string) => {
    if (linkInviteRequest?.token !== token) return declineFriendRequest(token);
    await declineInvite(token);
    setLinkInviteRequest(null);
    setInviteStatus("");
    clearFriendInviteQuery();
  }, [clearFriendInviteQuery, declineFriendRequest, declineInvite, linkInviteRequest]);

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
    const sourceTrip = listedTrips.find((trip) => trip.id === tripId);
    const isOwner = !sourceTrip?.ownerId || sourceTrip.ownerId === user?.id;
    setDeleteConfirmTrip({ id: tripId, name: tripName, isOwner });
    setDeleteAcknowledged(false);
    setDeleteConfirmOpen(true);
  }

  function closeDeleteConfirm() {
    setDeleteConfirmOpen(false);
    setDeleteConfirmTrip(null);
    setDeleteAcknowledged(false);
  }

  async function handleDeleteConfirm() {
    if (!deleteConfirmTrip || !deleteAcknowledged) return;
    await deleteTrip(deleteConfirmTrip.id);
    closeDeleteConfirm();
  }

  useAccessibleOverlay({
    open: deleteConfirmOpen,
    containerRef: deleteDialogRef,
    onClose: () => setDeleteConfirmOpen(false),
  });

  function switchView(next: View) {
    setActiveArticle(null);
    router.push(
      hrefFor(
        next === "trips"
          ? ENDPOINTS.trips
          : next === "news"
            ? ENDPOINTS.news
            : ENDPOINTS.friends,
      ),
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
          <button type="button" className={styles.mobileBrand} onClick={() => router.push(hrefFor(ENDPOINTS.trips))}><span className={styles.phoneBrand}>BELTRIPPLANNER</span><span className={styles.tabletBrand}>BELTRIP</span></button>
          <button type="button" aria-label={t("notifications.title")} className={styles.mobileIcon} onClick={() => setNotificationsOpen(true)}><Bell size={22} />{reminderUnreadCount > 0 && <span className={styles.notificationBadge}>{reminderUnreadCount > 99 ? "99+" : reminderUnreadCount}</span>}</button>
        </header>
        <aside className={styles.sidebar}>
          <div className={styles.sidebarTop}>
            <button type="button" className={styles.brand} onClick={() => router.push(hrefFor(ENDPOINTS.trips))}>
              <strong>BELTRIP</strong><span>{t("publicLayout.tagline")}</span>
            </button>
            <nav className={styles.nav}>
              <button type="button" data-view="news" data-endpoint={ENDPOINTS.news} className={cn(styles.navItem, view === "news" && styles.active)} onClick={() => switchView("news")}><Newspaper size={18} /><span>{t("personal.news.title")}</span></button>
              <button type="button" data-view="trips" data-endpoint={ENDPOINTS.trips} className={cn(styles.navItem, view === "trips" && styles.active)} onClick={() => switchView("trips")}><Compass size={18} /><span>{t("personal.trips.title")}</span></button>
              <button type="button" data-view="friends" data-endpoint={ENDPOINTS.friends} className={cn(styles.navItem, view === "friends" && styles.active)} onClick={() => switchView("friends")}><UsersRound size={19} /><span>{t("personal.friends.title")}</span></button>
            </nav>
          </div>
          <div className={styles.sidebarBottom}>
            <ActionButton endpoint={ENDPOINTS.plan} className={styles.planCard} label={t("personal.plan.openSettings")} onClick={() => router.push(hrefFor(ENDPOINTS.plan))}>
              <span className={styles.planTop}><span>{t("subscription.yourPlan")}</span></span>
              <strong className={styles.planName}>{subscriptionTierName(t, tier)}</strong>
              <span className={styles.upgradeText}>{t("personal.plan.upgrade")} {"->"}</span>
            </ActionButton>
            <button type="button" className={styles.notificationsButton} onClick={() => setNotificationsOpen(true)} aria-label={t("notifications.title")}>
              <Bell size={18} />
              <span>{t("notifications.title")}</span>
              {reminderUnreadCount > 0 && <span className={styles.notificationBadge}>{reminderUnreadCount > 99 ? "99+" : reminderUnreadCount}</span>}
            </button>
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
                <span
                  className={styles.profileAvatar}
                  style={(user?.avatar || profile.avatar) ? { backgroundImage: `url("${user?.avatar || profile.avatar}")` } : undefined}
                  aria-label={profile.name || user?.name || t("personal.profile.traveler")}
                >
                  {!(user?.avatar || profile.avatar) && (initials(profile.name || user?.name || t("personal.profile.traveler")) || t("personal.profile.initialsFallback"))}
                </span>
                <span><strong>{profile.name || user?.name || t("personal.profile.yourProfile")}</strong><small>{t("personal.profile.view")}</small></span>
              </button>
            </div>
          </div>
        </aside>
        <section className={styles.content}>
          {view === "trips" && <TripsView tripCards={tripCards} onOpenTrip={openTrip} onDeleteTrip={confirmDeleteTrip} />}
          {view === "friends" && (
            <FriendsView
              friends={friends}
              incomingRequests={visibleFriendRequests}
              onAcceptRequest={acceptVisibleFriendRequest}
              onDeclineRequest={declineVisibleFriendRequest}
              onOpenAdd={() => setFriendModalOpen(true)}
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
        <NotificationCenter
          isOpen={notificationsOpen}
          onClose={() => setNotificationsOpen(false)}
          onUnreadCountChange={setReminderUnreadCount}
        />
        {friendModalOpen && (
          <AddFriendModal
            onClose={() => setFriendModalOpen(false)}
            onSendRequest={sendFriendRequest}
            onCreateInviteLink={makeFriendInviteLink}
            inviter={{ name: profile.name || user?.name || t("personal.profile.traveler"), email: profile.email || user?.email || "traveler@vandrouka.local" }}
          />
        )}
        {deleteConfirmOpen && deleteConfirmTrip && (
          <div className={styles.modalBackdrop} role="presentation" onMouseDown={closeDeleteConfirm}>
            <div ref={deleteDialogRef} role="dialog" aria-modal="true" aria-label={t("personal.trips.deleteConfirm")} tabIndex={-1} className={styles.deleteConfirmCard} onMouseDown={(e) => e.stopPropagation()}>
              <h2>{t("personal.trips.deleteConfirm")}</h2>
              <p>
                {deleteConfirmTrip.isOwner
                  ? t("personal.trips.deleteConfirmText", { name: deleteConfirmTrip.name })
                  : t("personal.trips.leaveConfirmText", { name: deleteConfirmTrip.name })}
              </p>
              <label className={styles.deleteAcknowledge}>
                <input
                  type="checkbox"
                  checked={deleteAcknowledged}
                  onChange={(event) => setDeleteAcknowledged(event.target.checked)}
                />
                <span>{t("personal.trips.deleteAcknowledge")}</span>
              </label>
              <div className={styles.deleteConfirmActions}>
                <button type="button" className={styles.deleteCancelBtn} onClick={closeDeleteConfirm}>{t("personal.trips.cancel")}</button>
                <button type="button" className={styles.deleteBtn} disabled={!deleteAcknowledged} onClick={handleDeleteConfirm}>{t("personal.trips.deleteConfirmBtn")}</button>
              </div>
            </div>
          </div>
        )}
        <nav className={styles.mobileBottomNav} aria-label={t("personal.trips.title")}>
          <button type="button" className={view === "news" ? styles.active : undefined} onClick={() => switchView("news")}><Newspaper size={22} /><span>{t("personal.news.title")}</span></button>
          <button type="button" className={view === "trips" ? styles.active : undefined} onClick={() => switchView("trips")}><Compass size={22} /><span>{t("personal.trips.title")}</span></button>
          <button type="button" className={view === "friends" ? styles.active : undefined} onClick={() => switchView("friends")}><UsersRound size={22} /><span>{t("personal.friends.title")}</span></button>
        </nav>
      </div>
    </main>
  );
}

export const PersonalSessionPage = withMessages("articles", PersonalSessionPageView);
