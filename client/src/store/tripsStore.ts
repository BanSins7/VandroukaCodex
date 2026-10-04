import { create } from "zustand";
import { persist } from "zustand/middleware";
import { TravelRoute } from "../lib/ai";
import { ApiError, api, getAccessToken, tryRefreshTokens } from "../lib/apiClient";
import { toDateInputValue } from "../lib/dateUtils";
import type { TripCreationState } from "../types/tripCreationState";
import { DEFAULT_TRIP_CREATION_STATE } from "../types/tripCreationState";
import { isPhantomTripMember, sanitizeTripMembers } from "../lib/tripMembers";
import { getListedTrips, isUnfinishedTripShell } from "../lib/tripList";
import { buildGuestTripSummaryMessage } from "../lib/tripSummarySystemMessage";
import { countUnreadMessages } from "../lib/tripChatCardActions";

// Ленивый геттер isGuest — избегаем циклического импорта authStore ↔ tripsStore
function getIsGuest(): boolean {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { useAuthStore } = require("./authStore");
    return useAuthStore.getState().isGuest ?? false;
  } catch {
    return false;
  }
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  at: number;
}

export interface PollOption {
  id: string;
  text: string;
  voterIds: string[];
}

export interface Poll {
  question: string;
  options: PollOption[];
}

export type ChatAttachment =
  | { type: "excursion"; title: string; image: string; duration: string; price: string; description: string }
  | {
      type: "hotel-vote";
      hotels: Array<{
        id: string;
        name: string;
        stars: number;
        price: string;
        badge?: string;
        image?: string;
        location?: string;
        rating?: number;
        nights?: number;
        url?: string;
        source?: string;
      }>;
    }
  | {
      type: "restaurant-pick";
      restaurants: Array<{
        id: string;
        name: string;
        cuisine: string;
        price: string;
        rating: number;
        image?: string;
        tag?: string;
        url?: string;
        source?: string;
      }>;
    }
  | {
      type: "activity-grid";
      title?: string;
      items: Array<{
        id: string;
        title: string;
        image?: string;
        duration: string;
        price: string;
        tag?: string;
        url?: string;
        source?: string;
      }>;
    }
  | {
      type: "budget-split";
      currency: string;
      total: string;
      perPerson: string;
      lines: Array<{ id: string; label: string; amount: string; share: string }>;
    }
  | {
      type: "transport";
      options: Array<{
        id: string;
        mode: string;
        from: string;
        to: string;
        duration: string;
        price: string;
        image: string;
        url?: string;
        source?: string;
      }>;
    }
  | {
      type: "place-spotlight";
      title: string;
      subtitle: string;
      image: string;
      rating: number;
      tips: string[];
      cta: string;
    }
  | {
      type: "quick-picks";
      items: Array<{ id: string; label: string; prompt: string; image: string }>;
    }
  | { type: "booking"; title: string; status: string; date: string; amount: string; image?: string }
  | { type: "calendar"; events: Array<{ title: string; date: string; time?: string }> }
  | {
      type: "route-update";
      points: string[];
      summary: string;
      stops?: Array<{ name: string; catalogId?: string; coordinates: [number, number]; description?: string }>;
    }
  | { type: "sources"; sources: Array<{ title: string; url?: string }> }
  | { type: "trip-summary" }
  | { type: "system-event"; event: "member-left" | "member-removed"; actorName: string };

export interface GroupMessage {
  id: string;
  userId: string;
  text: string;
  timestamp: string;
  type: "user" | "system" | "poll" | "ai";
  authorRole?: "organizer" | "member" | "curator" | "ai" | "system";
  replyTo?: string;
  reactions?: Array<{ emoji: string; userIds: string[] }>;
  poll?: Poll;
  userName?: string;
  userAvatar?: string;
  attachments?: ChatAttachment[];
  editedAt?: string;
  deleted?: boolean;
}

export interface TripTask {
  id: string;
  tripId: string;
  title: string;
  description: string;
  assigneeId: string | null;
  assigneeName: string | null;
  createdBy: string;
  completed: boolean;
  completedAt: string | null;
  completedBy: string | null;
  position: number;
  createdAt: string;
  updatedAt: string;
}

export interface LiveLocation {
  userId: string;
  userName: string;
  lat: number;
  lng: number;
  at: number;
}

export interface MemberPreferences {
  dietaryRestrictions: string;
  activityLevel: "low" | "medium" | "high";
  bringing: string;
  notes: string;
}

export interface TripMember {
  id: string;
  membershipId?: string;
  name: string;
  email: string;
  avatar?: string;
  role: "organizer" | "member";
  joinedAt: string;
  preferences?: MemberPreferences;
  status?: "ready" | "adding_stops" | "pending_bookings" | "planning";
  location?: string;
}

export interface PendingInvite {
  id: string;
  email: string | null;
  status: "pending" | "accepted" | "declined" | "revoked" | "expired";
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface TripPermissions {
  role: "organizer" | "member" | "curator";
  can_edit: boolean;
  can_invite: boolean;
  can_delete: boolean;
  can_leave: boolean;
  can_chat: boolean;
  can_edit_route: boolean;
  can_edit_participant_transport: boolean;
  can_edit_calendar: boolean;
  can_edit_budget: boolean;
  group_status: "active" | "closed" | "archived";
}

export interface TripBooking {
  id: string;
  type: "ticket" | "hotel" | "transfer" | "activity" | "food" | "other";
  title: string;
  description?: string;
  amount: number;
  currency: "BYN" | "EUR" | "USD" | "RUB";
  paidBy: string;        // userId
  splitWith: string[];   // userIds (пустой = только paidBy)
  status: "pending" | "confirmed" | "cancelled";
  category: "transport" | "accommodation" | "food" | "activities" | "other";
  details?: Record<string, unknown>;
  createdAt: string;
  updatedAt?: string;
}

export interface Trip {
  id: string;
  ownerId?: string;           // set from server; undefined for guest/local trips
  name: string;
  description: string;
  note?: string;
  startDate?: string;
  endDate?: string;
  createdAt: string;
  updatedAt: string;
  aiMessages: ChatMessage[];
  route: TravelRoute | null;
  groupMessages: GroupMessage[];
  routePoints: Array<{
    id: string;
    name: string;
    coordinates: [number, number];
    description: string;
    estimatedTime: string;
  }>;
  totalBudget: number;
  currency?: "BYN" | "EUR" | "USD" | "RUB";
  bookings: TripBooking[];
  participantIds: string[];
  members: TripMember[];
  pendingInvites: PendingInvite[];
  tasks: TripTask[];
  liveLocations: LiveLocation[];
  activityVotes: Record<string, string[]>;          // activityId → userId[]
  itinerary: Record<string, string[]>;              // "day-0" | "day-1" | ... → activityIds[]
  memberTransportCosts?: Record<string, number>;    // userId → transport cost in BYN (from MapView)
  workspaceMode?: "solo" | "group";
  groupStatus?: "active" | "closed" | "archived";
  permissions?: TripPermissions;
  /** Cursor for loading older chat messages (created_at of oldest loaded page) */
  chatNextCursor?: string | null;
  chatHasMore?: boolean;
  lastReadMessageId?: string;
  /** True while the initial chat history fetch is in flight */
  groupMessagesLoading?: boolean;
  /** Trip creation wizard JSON (server-persisted) */
  creationState?: TripCreationState;
  /** Route stop previews from GET /trips (name + image for dashboard cards) */
  locationPreviews?: Array<{ id: string; name: string; image?: string }>;
}

interface TripsState {
  trips: Trip[];
  activeTrip: string | null;
  isLoading: boolean;

  // Sync with backend
  fetchTrips: () => Promise<void>;
  syncTrip: (tripId: string) => Promise<void>;

  setCreationState: (tripId: string, state: TripCreationState) => void;
  patchCreationState: (tripId: string, partial: Partial<TripCreationState>) => Promise<TripCreationState>;

  // Local + remote actions
  createTrip: (name: string, description?: string) => Promise<string>;
  deleteTrip: (tripId: string) => Promise<void>;
  setActiveTrip: (tripId: string) => void;
  updateTrip: (tripId: string, updates: Partial<Trip>) => Promise<void>;

  // AI Chat (local only — AI stays in Next.js)
  addAIMessage: (tripId: string, message: ChatMessage) => void;
  clearAIMessages: (tripId: string) => void;
  setRoute: (tripId: string, route: TravelRoute | null) => void;

  // Group Chat
  addGroupMessage: (tripId: string, message: GroupMessage) => void;
  updateGroupMessage: (tripId: string, messageId: string, updates: Partial<GroupMessage>) => void;
  fetchGroupMessages: (tripId: string) => Promise<void>;
  loadMoreGroupMessages: (tripId: string) => Promise<boolean>;
  markChatRead: (tripId: string, lastReadMessageId: string) => Promise<void>;
  fetchChatReadState: (tripId: string) => Promise<void>;
  removeGroupMessage: (tripId: string, messageId: string) => void;
  prependGroupMessages: (tripId: string, messages: GroupMessage[], nextCursor: string | null) => void;

  // Members
  addMember: (tripId: string, member: TripMember) => void;
  removeMember: (tripId: string, memberId: string) => Promise<void>;
  addPendingInvite: (tripId: string, invite: PendingInvite) => void;
  removePendingInvite: (tripId: string, inviteIdOrEmail: string) => Promise<void>;
  sendInvites: (tripId: string, emails: string[]) => Promise<void>;
  createInviteLink: (tripId: string) => Promise<string>;
  resendInvite: (tripId: string, inviteId: string) => Promise<string | null>;
  leaveTrip: (tripId: string) => Promise<void>;
  setGroupStatus: (tripId: string, status: "active" | "closed" | "archived") => Promise<void>;

  // Route & Budget (local)
  setRoutePoints: (tripId: string, points: Trip["routePoints"]) => void;
  updateBudget: (tripId: string, budget: number) => void;

  // Bookings
  addBooking: (tripId: string, booking: TripBooking) => void;
  updateBooking: (tripId: string, bookingId: string, updates: Partial<TripBooking>) => void;
  removeBooking: (tripId: string, bookingId: string) => void;

  // Tasks (shared checklist)
  fetchTasks: (tripId: string) => Promise<void>;
  addTask: (tripId: string, task: TripTask) => void;
  updateTask: (tripId: string, taskId: string, updates: Partial<TripTask>) => void;
  removeTask: (tripId: string, taskId: string) => void;

  // Activity voting
  voteActivity: (tripId: string, activityId: string, userId: string) => void;
  unvoteActivity: (tripId: string, activityId: string, userId: string) => void;

  // Member activity selections (which user added which activity to route)
  setMemberActivitySelection: (tripId: string, userId: string, activityId: string, selected: boolean) => void;

  // Per-participant transport costs (set by MapView when city route is calculated)
  setMemberTransportCost: (tripId: string, userId: string, cost: number) => void;

  // Itinerary
  updateItinerary: (tripId: string, dayKey: string, activityIds: string[]) => void;

  // Member preferences
  updateMemberPreferences: (tripId: string, memberId: string, preferences: MemberPreferences) => void;

  // Live locations (WS-only, not persisted)
  setLiveLocation: (tripId: string, loc: LiveLocation) => void;
  removeLiveLocation: (tripId: string, userId: string) => void;
  setLiveLocations: (tripId: string, locs: LiveLocation[]) => void;

  // Getters
  getActiveTrip: () => Trip | null;
  getTripById: (tripId: string) => Trip | null;
  selectUnreadCount: (userId: string | undefined) => number;
  selectTripUnreadCount: (tripId: string, userId: string | undefined) => number;

  /** Drop stale local/mock trips after auth — server is source of truth. */
  clearAuthTrips: () => void;
}

const WELCOME_MESSAGE: ChatMessage = {
  id: "welcome",
  role: "assistant",
  content: `Привет! 👋 Я **Алеся, AI-гид BELTRIP** по Беларуси.\n\nОтвечу на вопросы о вашем текущем маршруте, местах и логистике поездки.\n\nУпомяните @Алесю в чате, когда понадобится туристическая справка или совет по текущему плану. 🗺️`,
  at: Date.now(),
};

function getAuthUserId(): string | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { useAuthStore } = require("./authStore");
    const { user, isGuest, isAuthenticated } = useAuthStore.getState();
    if (!isAuthenticated || isGuest) return null;
    return user?.id ?? null;
  } catch {
    return null;
  }
}

function mapApiMember(m: Record<string, unknown>) {
  return {
    id: m.id as string,
    membershipId: m.membershipId as string | undefined,
    name: m.name as string,
    email: m.email as string,
    avatar: m.avatar as string | undefined,
    role: m.role as TripMember["role"],
    joinedAt: (m.joinedAt ?? m.joined_at) as string,
    status: m.status as TripMember["status"] | undefined,
  };
}

async function prunePhantomMembers(tripId: string, ownerId: string | undefined, members: TripMember[]) {
  const userId = getAuthUserId();
  if (!userId || ownerId !== userId) return members;
  const phantoms = members.filter(isPhantomTripMember);
  if (!phantoms.length) return members;
  await Promise.all(
    phantoms.map((m) => api.delete(`/trips/${tripId}/members/${m.id}`).catch(() => undefined))
  );
  return members.filter((m) => !isPhantomTripMember(m));
}

function mapApiMessage(m: Record<string, unknown>): GroupMessage {
  return {
    id: m.id as string,
    userId: m.user_id as string,
    text: m.text as string,
    timestamp: m.created_at as string,
    type: (m.type as GroupMessage["type"]) ?? "user",
    authorRole: m.author_role as GroupMessage["authorRole"],
    replyTo: (m.reply_to as string | null) ?? undefined,
    reactions: (m.reactions as GroupMessage["reactions"]) ?? [],
    poll: (m.poll as Poll | null) ?? undefined,
    userName: m.user_name as string | undefined,
    userAvatar: m.user_avatar as string | undefined,
    attachments: (m.attachments as ChatAttachment[] | undefined) ?? undefined,
    editedAt: (m.edited_at as string | null) ?? undefined,
  };
}

/** Keep in-flight local messages when a fetch races with a new AI reply. */
function mergeGroupMessages(server: GroupMessage[], existing: GroupMessage[]): GroupMessage[] {
  const byId = new Map<string, GroupMessage>();
  for (const message of server) byId.set(message.id, message);
  for (const message of existing) {
    if (!byId.has(message.id)) byId.set(message.id, message);
  }
  return Array.from(byId.values()).sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
  );
}

function shellTripIdsToPurge(trips: Trip[], keepTripId: string | null): string[] {
  return trips
    .filter((trip) => trip.id !== keepTripId && isUnfinishedTripShell(trip))
    .map((trip) => trip.id);
}

async function deleteTripsRemote(tripIds: string[]): Promise<void> {
  if (getIsGuest() || tripIds.length === 0) return;
  await Promise.all(
    tripIds.map((id) =>
      api.delete(`/trips/${id}`).catch((err) => {
        console.warn("[trips] delete failed:", id, err);
      }),
    ),
  );
}

function mapApiTrip(apiTrip: any): Trip {
  const rawMembers = (apiTrip.members ?? []).map(mapApiMember);
  const members = sanitizeTripMembers(rawMembers);
  return {
    id: apiTrip.id,
    ownerId: apiTrip.owner_id,
    name: apiTrip.name,
    description: apiTrip.description ?? "",
    note: apiTrip.note ?? "",
    startDate: toDateInputValue(apiTrip.start_date) || undefined,
    endDate: toDateInputValue(apiTrip.end_date) || undefined,
    createdAt: apiTrip.created_at,
    updatedAt: apiTrip.updated_at,
    aiMessages: [WELCOME_MESSAGE],
    route: apiTrip.route ?? null,
    groupMessages: [],
    routePoints: [],
    totalBudget: Number(apiTrip.total_budget ?? 0),
    currency: apiTrip.currency ?? undefined,
    bookings: [],
    participantIds: members.map((m) => m.id),
    members,
    pendingInvites: (apiTrip.pending_invites ?? []).map((i: any) => ({
      id: i.id,
      email: i.email,
      status: i.status,
      expiresAt: i.expiresAt ?? i.expires_at,
      createdAt: i.createdAt ?? i.created_at,
      updatedAt: i.updatedAt ?? i.updated_at,
    })),
    tasks: [],
    liveLocations: [],
    activityVotes: {},
    itinerary: {},
    workspaceMode: apiTrip.workspace_mode ?? undefined,
    groupStatus: apiTrip.group_status ?? apiTrip.permissions?.group_status ?? "active",
    permissions: apiTrip.permissions ?? undefined,
    creationState: apiTrip.creationState ?? apiTrip.creation_state ?? undefined,
    locationPreviews: (apiTrip.locationPreviews ?? apiTrip.location_previews ?? []).map(
      (preview: { id?: string; name?: string; image?: string }) => ({
        id: preview.id ?? preview.name ?? "",
        name: preview.name ?? "",
        image: preview.image ?? undefined,
      }),
    ),
  };
}

export const useTripsStore = create<TripsState>()(
  persist(
    (set, get) => ({
      trips: [],
      activeTrip: null,
      isLoading: false,

      // ── Sync ────────────────────────────────────────────────────────────────

      fetchTrips: async () => {
        const isGuest = getIsGuest();
        if (isGuest) return; // гостям нечего загружать
        set({ isLoading: true });
        try {
          const apiTrips = await api.get<any[]>("/trips");
          const trips = apiTrips.map(mapApiTrip);
          // Сохраняем локальные AI-сообщения и маршруты
          set((state) => {
            const mergedServerTrips = trips.map((t) => {
              const existing = state.trips.find((e) => e.id === t.id);
              // Prefer server route (has latest memberSelections from other participants),
              // but fall back to local if server has none yet.
              const mergedRoute = t.route ?? existing?.route ?? null;
              const mergedCreationState = (() => {
                const fromServer = t.creationState;
                const fromLocal = existing?.creationState;
                if (!fromLocal) return fromServer;
                if (!fromServer) return fromLocal;
                if (fromLocal.onboardingCompleted && !fromServer.onboardingCompleted) {
                  return { ...fromServer, onboardingCompleted: true };
                }
                return fromServer;
              })();
              return existing
                ? {
                    ...t,
                    creationState: mergedCreationState,
                    aiMessages: existing.aiMessages,
                    route: mergedRoute,
                    groupMessages: existing.groupMessages,
                    // Preserve local activityVotes so votes don't reset on refetch
                    activityVotes: existing.activityVotes ?? {},
                    itinerary: existing.itinerary ?? {},
                  }
                : { ...t, creationState: mergedCreationState };
            });
            const serverIds = new Set(mergedServerTrips.map((t) => t.id));
            const pendingLocalTrips = state.trips.filter(
              (t) => t.ownerId && !serverIds.has(t.id),
            );
            const allTrips = [...mergedServerTrips, ...pendingLocalTrips];
            const keepTripId = state.activeTrip;
            const shellIds = shellTripIdsToPurge(allTrips, keepTripId);
            const cleanedTrips = allTrips.filter((trip) => !shellIds.includes(trip.id));
            const listedTrips = getListedTrips(cleanedTrips);
            if (shellIds.length > 0) {
              void deleteTripsRemote(shellIds);
            }
            return {
              isLoading: false,
              trips: cleanedTrips,
              activeTrip:
                keepTripId && cleanedTrips.some((t) => t.id === keepTripId)
                  ? keepTripId
                  : listedTrips[0]?.id ?? null,
            };
          });
          void Promise.all(
            apiTrips.map(async (raw) => {
              const rawMembers = (raw.members ?? []).map(mapApiMember);
              if (!rawMembers.some(isPhantomTripMember)) return;
              await prunePhantomMembers(raw.id, raw.owner_id, rawMembers);
              await get().syncTrip(raw.id);
            })
          ).catch((err) => console.warn("[trips] phantom member cleanup failed:", err));
        } catch (err) {
          set((state) => ({
            isLoading: false,
            trips: state.trips.filter((t) => Boolean(t.ownerId)),
            activeTrip:
              state.activeTrip && state.trips.some((t) => t.id === state.activeTrip && t.ownerId)
                ? state.activeTrip
                : null,
          }));
          if (err instanceof ApiError && err.status === 401) return;
          console.error("[trips] fetchTrips error:", err);
        }
      },

      syncTrip: async (tripId) => {
        try {
          const apiTrip = await api.get<any>(`/trips/${tripId}`);
          const rawMembers = (apiTrip.members ?? []).map(mapApiMember);
          await prunePhantomMembers(tripId, apiTrip.owner_id, rawMembers);
          let updated = mapApiTrip(apiTrip);
          if (rawMembers.some(isPhantomTripMember)) {
            const refreshed = await api.get<any>(`/trips/${tripId}`);
            updated = mapApiTrip(refreshed);
          }
          set((state) => ({
            trips: state.trips.map((t) => {
              if (t.id !== tripId) return t;
              return {
                ...updated,
                aiMessages: t.aiMessages,
                // Always take server route to get latest memberSelections from all participants
                route: updated.route ?? t.route,
                groupMessages: t.groupMessages,
                activityVotes: t.activityVotes ?? {},
                itinerary: t.itinerary ?? {},
                creationState: updated.creationState ?? t.creationState,
                bookings: t.bookings?.length ? t.bookings : updated.bookings,
                tasks: t.tasks?.length ? t.tasks : updated.tasks,
                routePoints: t.routePoints?.length ? t.routePoints : updated.routePoints,
              };
            }),
          }));
        } catch (err) {
          if (err instanceof ApiError && err.status === 404) {
            console.warn("[trips] syncTrip skipped: trip not found on server", { tripId });
            return;
          }
          if (err instanceof ApiError && err.status === 401) return;
          console.error("[trips] syncTrip error:", err);
        }
      },

      setCreationState: (tripId, state) => {
        set((s) => ({
          trips: s.trips.map((t) =>
            t.id === tripId ? { ...t, creationState: state, updatedAt: new Date().toISOString() } : t
          ),
        }));
      },

      patchCreationState: async (tripId, partial) => {
        const trip = get().trips.find((t) => t.id === tripId);
        const current = trip?.creationState ?? DEFAULT_TRIP_CREATION_STATE;
        const merged = { ...current, ...partial };
        if (current.onboardingCompleted === true && partial.onboardingCompleted !== false) {
          merged.onboardingCompleted = true;
        }

        if (getIsGuest()) {
          set((s) => ({
            trips: s.trips.map((t) =>
              t.id === tripId
                ? { ...t, creationState: merged, updatedAt: new Date().toISOString() }
                : t
            ),
          }));
          return merged;
        }

        const saved = await api.patch<TripCreationState>(`/trips/${tripId}/creation`, partial);
        set((s) => ({
          trips: s.trips.map((t) =>
            t.id === tripId
              ? { ...t, creationState: saved, updatedAt: new Date().toISOString() }
              : t
          ),
        }));
        return saved;
      },

      // ── CRUD ────────────────────────────────────────────────────────────────

      createTrip: async (name, description = "") => {
        const isGuest = getIsGuest();

        // Гостевой режим — только локально, без API
        if (isGuest) {
          const tripId = `trip-${Date.now()}`;
          const newTrip: Trip = {
            id: tripId,
            name,
            description,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            aiMessages: [WELCOME_MESSAGE],
            route: null,
            groupMessages: [buildGuestTripSummaryMessage(tripId)],
            routePoints: [],
            totalBudget: 0,
            bookings: [],
            participantIds: [],
            members: [],
            pendingInvites: [],
            tasks: [],
            liveLocations: [],
            activityVotes: {},
            itinerary: {},
            creationState: { ...DEFAULT_TRIP_CREATION_STATE },
          };
          set((state) => ({
            trips: [...state.trips, newTrip],
            activeTrip: tripId,
          }));
          return tripId;
        }

        // Авторизованный — через API
        const apiTrip = await api.post<any>("/trips", { name, description });
        const trip = mapApiTrip(apiTrip);
        trip.aiMessages = [WELCOME_MESSAGE];
        set((state) => ({
          trips: [...state.trips, trip],
          activeTrip: trip.id,
        }));
        return trip.id;
      },

      deleteTrip: async (tripId) => {
        const { trips, activeTrip } = get();
        const targetTrip = trips.find((trip) => trip.id === tripId);
        const currentUserId = getAuthUserId();
        const keepTripId = activeTrip && activeTrip !== tripId ? activeTrip : null;
        const shellIds = shellTripIdsToPurge(trips, keepTripId).filter((id) => id !== tripId);
        const removeIds = [tripId, ...shellIds];

        if (!getIsGuest()) {
          if (targetTrip?.ownerId && currentUserId && targetTrip.ownerId !== currentUserId) {
            await api.delete(`/trips/${tripId}/members/${currentUserId}`);
          } else {
            try {
              await api.delete(`/trips/${tripId}`);
            } catch (error) {
              if (!(error instanceof ApiError) || error.status !== 403 || !currentUserId) throw error;
              await api.delete(`/trips/${tripId}/members/${currentUserId}`);
            }
          }
          await deleteTripsRemote(shellIds);
        }

        set((state) => ({
          trips: state.trips.filter((t) => !removeIds.includes(t.id)),
          activeTrip:
            state.activeTrip && removeIds.includes(state.activeTrip) ? null : state.activeTrip,
        }));
      },

      setActiveTrip: (tripId) => set({ activeTrip: tripId }),

      updateTrip: async (tripId, updates) => {
        const isGuest = getIsGuest();
        const { members: _members, participantIds: _participantIds, ...remoteUpdates } = updates;
        const safeUpdates = isGuest ? updates : remoteUpdates;
        const previousTrip = get().trips.find((trip) => trip.id === tripId);

        set((state) => ({
          trips: state.trips.map((t) =>
            t.id === tripId ? { ...t, ...safeUpdates, updatedAt: new Date().toISOString() } : t
          ),
        }));
        if (isGuest) return;

        try {
          const apiTrip = await api.patch<any>(`/trips/${tripId}`, {
            name: remoteUpdates.name,
            description: remoteUpdates.description,
            startDate: remoteUpdates.startDate,
            endDate: remoteUpdates.endDate,
            route: remoteUpdates.route,
            totalBudget: remoteUpdates.totalBudget,
            currency: remoteUpdates.currency,
            note: remoteUpdates.note,
            workspaceMode: remoteUpdates.workspaceMode,
          });
          const updated = mapApiTrip(apiTrip);
          set((state) => ({
            trips: state.trips.map((current) =>
              current.id !== tripId
                ? current
                : {
                    ...current,
                    ...updated,
                    aiMessages: current.aiMessages,
                    groupMessages: current.groupMessages,
                    routePoints: current.routePoints,
                    bookings: current.bookings,
                    tasks: current.tasks,
                    liveLocations: current.liveLocations,
                    activityVotes: current.activityVotes,
                    itinerary: current.itinerary,
                  }
            ),
          }));
        } catch (err) {
          if (previousTrip) {
            set((state) => ({
              trips: state.trips.map((trip) => (trip.id === tripId ? previousTrip : trip)),
            }));
          }
          console.error("[trips] updateTrip error:", err);
          throw err;
        }
      },

      // ── AI Chat (local) ──────────────────────────────────────────────────────

      addAIMessage: (tripId, message) => {
        set((state) => ({
          trips: state.trips.map((t) =>
            t.id === tripId
              ? { ...t, aiMessages: [...t.aiMessages, message], updatedAt: new Date().toISOString() }
              : t
          ),
        }));
      },

      clearAIMessages: (tripId) => {
        set((state) => ({
          trips: state.trips.map((t) =>
            t.id === tripId
              ? { ...t, aiMessages: [WELCOME_MESSAGE], updatedAt: new Date().toISOString() }
              : t
          ),
        }));
      },

      setRoute: (tripId, route) => {
        set((state) => ({
          trips: state.trips.map((t) =>
            t.id === tripId ? { ...t, route, updatedAt: new Date().toISOString() } : t
          ),
        }));
        // Sync route to backend только для авторизованных
        const isGuest = getIsGuest();
        if (!isGuest && route) {
          api.patch(`/trips/${tripId}`, { route }).catch(console.error);
        }
      },

      // ── Group Chat ───────────────────────────────────────────────────────────

      fetchGroupMessages: async (tripId) => {
        const isGuest = getIsGuest();
        if (isGuest) return;
        // Холодная перезагрузка дашборда поездки: persisted isAuthenticated=true,
        // но модульный access-токен в apiClient ещё не восстановлен initializeAuth.
        // Без этого фетч уйдёт без Authorization, упадёт на 401 и сообщения Алеси
        // не подтянутся. Принудительно дёргаем refresh-флоу, если токена нет.
        if (!getAccessToken()) {
          try { await tryRefreshTokens(); } catch { /* ignore — основной api.get сам попытается */ }
        }
        set((state) => ({
          trips: state.trips.map((t) =>
            t.id === tripId ? { ...t, groupMessagesLoading: true } : t
          ),
        }));
        try {
          const [res, readRes] = await Promise.all([
            api.get<{ items?: Record<string, unknown>[]; next_cursor?: string | null } | Record<string, unknown>[]>(
              `/trips/${tripId}/messages?limit=50`
            ),
            api.get<{ last_read_message_id?: string | null }>(`/trips/${tripId}/messages/read`).catch(() => ({
              last_read_message_id: null,
            })),
          ]);
          const msgs = Array.isArray(res) ? res : (res.items ?? []);
          const mapped = msgs.map((m) => mapApiMessage(m as Record<string, unknown>));
          const nextCursor = Array.isArray(res) ? null : (res.next_cursor ?? null);
          set((state) => ({
            trips: state.trips.map((t) =>
              t.id === tripId
                ? {
                    ...t,
                    groupMessages: mergeGroupMessages(mapped, t.groupMessages),
                    chatNextCursor: nextCursor,
                    chatHasMore: Boolean(nextCursor),
                    lastReadMessageId: readRes.last_read_message_id ?? t.lastReadMessageId,
                  }
                : t
            ),
          }));
        } catch (err) {
          if (err instanceof ApiError && err.status === 401) return;
          console.error("[trips] fetchGroupMessages error:", err);
        } finally {
          set((state) => ({
            trips: state.trips.map((t) =>
              t.id === tripId ? { ...t, groupMessagesLoading: false } : t
            ),
          }));
        }
      },

      loadMoreGroupMessages: async (tripId) => {
        const isGuest = getIsGuest();
        if (isGuest) return false;
        const trip = get().trips.find((t) => t.id === tripId);
        if (!trip?.chatHasMore || !trip.chatNextCursor) return false;
        try {
          const res = await api.get<{ items?: Record<string, unknown>[]; next_cursor?: string | null }>(
            `/trips/${tripId}/messages?limit=50&cursor=${encodeURIComponent(trip.chatNextCursor)}`
          );
          const msgs = res.items ?? [];
          const mapped = msgs.map((m) => mapApiMessage(m as Record<string, unknown>));
          get().prependGroupMessages(tripId, mapped, res.next_cursor ?? null);
          return mapped.length > 0;
        } catch (err) {
          console.error("[trips] loadMoreGroupMessages error:", err);
          return false;
        }
      },

      prependGroupMessages: (tripId, messages, nextCursor) => {
        set((state) => ({
          trips: state.trips.map((t) => {
            if (t.id !== tripId) return t;
            const existingIds = new Set(t.groupMessages.map((m) => m.id));
            const fresh = messages.filter((m) => !existingIds.has(m.id));
            return {
              ...t,
              groupMessages: [...fresh, ...t.groupMessages],
              chatNextCursor: nextCursor,
              chatHasMore: Boolean(nextCursor),
            };
          }),
        }));
      },

      markChatRead: async (tripId, lastReadMessageId) => {
        const isGuest = getIsGuest();
        set((state) => ({
          trips: state.trips.map((t) =>
            t.id === tripId ? { ...t, lastReadMessageId } : t
          ),
        }));
        if (isGuest) return;
        try {
          await api.post(`/trips/${tripId}/messages/read`, {
            last_read_message_id: lastReadMessageId,
          });
        } catch (err) {
          console.error("[trips] markChatRead error:", err);
        }
      },

      fetchChatReadState: async (tripId) => {
        const isGuest = getIsGuest();
        if (isGuest) return;
        try {
          const res = await api.get<{ last_read_message_id?: string | null }>(
            `/trips/${tripId}/messages/read`
          );
          set((state) => ({
            trips: state.trips.map((t) =>
              t.id === tripId
                ? { ...t, lastReadMessageId: res.last_read_message_id ?? undefined }
                : t
            ),
          }));
        } catch (err) {
          console.error("[trips] fetchChatReadState error:", err);
        }
      },

      removeGroupMessage: (tripId, messageId) => {
        set((state) => ({
          trips: state.trips.map((t) =>
            t.id === tripId
              ? {
                  ...t,
                  groupMessages: t.groupMessages.map((m) =>
                    m.id === messageId
                      ? { ...m, text: "", type: "system" as const, deleted: true }
                      : m
                  ),
                }
              : t
          ),
        }));
      },

      addGroupMessage: (tripId, message) => {
        set((state) => ({
          trips: state.trips.map((t) => {
            if (t.id !== tripId) return t;
            // Deduplicate by id — prevents double-add when both REST response and WS
            // broadcast deliver the same message for the sender.
            if (t.groupMessages.some((m) => m.id === message.id)) return t;
            return { ...t, groupMessages: [...t.groupMessages, message], updatedAt: new Date().toISOString() };
          }),
        }));
      },

      updateGroupMessage: (tripId, messageId, updates) => {
        set((state) => ({
          trips: state.trips.map((t) =>
            t.id === tripId
              ? {
                  ...t,
                  groupMessages: t.groupMessages.map((m) =>
                    m.id === messageId ? { ...m, ...updates } : m
                  ),
                }
              : t
          ),
        }));
      },

      // ── Members ──────────────────────────────────────────────────────────────

      addMember: (tripId, member) => {
        set((state) => ({
          trips: state.trips.map((t) =>
            t.id === tripId && !(t.members ?? []).find((m) => m.id === member.id)
              ? { ...t, members: [...(t.members ?? []), member], participantIds: [...t.participantIds, member.id] }
              : t
          ),
        }));
      },

      removeMember: async (tripId, memberId) => {
        const isGuest = getIsGuest();
        if (!isGuest) {
          await api.delete(`/trips/${tripId}/members/${memberId}`);
        }
        set((state) => ({
          trips: state.trips.map((t) =>
            t.id === tripId
              ? {
                  ...t,
                  members: (t.members ?? []).filter((m) => m.id !== memberId),
                  participantIds: t.participantIds.filter((id) => id !== memberId),
                }
              : t
          ),
        }));
      },

      addPendingInvite: (tripId, invite) => {
        set((state) => ({
          trips: state.trips.map((t) =>
            t.id === tripId
              ? { ...t, pendingInvites: [...(t.pendingInvites ?? []), invite] }
              : t
          ),
        }));
      },

      removePendingInvite: async (tripId, inviteIdOrEmail) => {
        const isGuest = getIsGuest();
        if (!isGuest) {
          const trip = get().getTripById(tripId);
          const invite = trip?.pendingInvites.find(
            (candidate) => candidate.id === inviteIdOrEmail || candidate.email === inviteIdOrEmail
          );
          if (invite?.id) {
            await api.post(`/trips/${tripId}/invites/${encodeURIComponent(invite.id)}/revoke`, {});
          } else {
            await api.delete(`/trips/${tripId}/invites/${encodeURIComponent(inviteIdOrEmail)}`);
          }
        }
        set((state) => ({
          trips: state.trips.map((t) =>
            t.id === tripId
              ? {
                  ...t,
                  pendingInvites: (t.pendingInvites ?? []).map((invite) =>
                    invite.id === inviteIdOrEmail || invite.email === inviteIdOrEmail
                      ? { ...invite, status: "revoked" as const, updatedAt: new Date().toISOString() }
                      : invite
                  ),
                }
              : t
          ),
        }));
      },

      sendInvites: async (tripId, emails) => {
        const isGuest = getIsGuest();
        if (isGuest) {
          return;
        }
        const results = await api.post<{ results: Array<{ id: string; email: string | null; status: string; expiresAt?: string }> }>(
          `/trips/${tripId}/invite`,
          { emails }
        );
        const failed = results.results.filter((result) => result.status === "delivery_failed");
        await get().syncTrip(tripId);
        if (failed.length > 0) {
          throw new Error(`Invite delivery failed for ${failed.map((result) => result.email).join(", ")}`);
        }
        return;
      },

      createInviteLink: async (tripId) => {
        const result = await api.post<{ url: string }>(`/trips/${tripId}/invite-link`, {});
        await get().syncTrip(tripId);
        return result.url;
      },

      resendInvite: async (tripId, inviteId) => {
        const result = await api.post<{ url?: string }>(
          `/trips/${tripId}/invites/${encodeURIComponent(inviteId)}/resend`,
          {}
        );
        await get().syncTrip(tripId);
        return result.url ?? null;
      },

      leaveTrip: async (tripId) => {
        await api.post(`/trips/${tripId}/leave`, {});
        set((state) => ({
          trips: state.trips.filter((trip) => trip.id !== tripId),
          activeTrip: state.activeTrip === tripId ? null : state.activeTrip,
        }));
      },

      setGroupStatus: async (tripId, status) => {
        await api.post(`/trips/${tripId}/group/status`, { status });
        set((state) => ({
          trips: state.trips.map((trip) =>
            trip.id === tripId
              ? {
                  ...trip,
                  groupStatus: status,
                  permissions: trip.permissions
                    ? { ...trip.permissions, group_status: status }
                    : trip.permissions,
                }
              : trip
          ),
        }));
      },

      // ── Route & Budget ───────────────────────────────────────────────────────

      setRoutePoints: (tripId, points) => {
        set((state) => ({
          trips: state.trips.map((t) =>
            t.id === tripId ? { ...t, routePoints: points } : t
          ),
        }));
      },

      updateBudget: (tripId, budget) => {
        set((state) => ({
          trips: state.trips.map((t) =>
            t.id === tripId ? { ...t, totalBudget: budget } : t
          ),
        }));
      },

      // ── Bookings ─────────────────────────────────────────────────────────────

      addBooking: (tripId, booking) => {
        set((state) => ({
          trips: state.trips.map((t) =>
            t.id === tripId ? { ...t, bookings: [...t.bookings, booking] } : t
          ),
        }));
      },

      updateBooking: (tripId, bookingId, updates) => {
        set((state) => ({
          trips: state.trips.map((t) =>
            t.id === tripId
              ? { ...t, bookings: t.bookings.map((b) => (b.id === bookingId ? { ...b, ...updates, updatedAt: new Date().toISOString() } : b)) }
              : t
          ),
        }));
      },

      removeBooking: (tripId, bookingId) => {
        set((state) => ({
          trips: state.trips.map((t) =>
            t.id === tripId
              ? { ...t, bookings: t.bookings.filter((b) => b.id !== bookingId) }
              : t
          ),
        }));
      },

      // ── Tasks ─────────────────────────────────────────────────────────────────

      fetchTasks: async (tripId) => {
        const isGuest = getIsGuest();
        if (isGuest) return;
        try {
          const rows = await api.get<any[]>(`/trips/${tripId}/tasks`);
          const tasks: TripTask[] = rows.map((r) => ({
            id: r.id,
            tripId: r.trip_id,
            title: r.title,
            description: r.description ?? "",
            assigneeId: r.assignee_id ?? null,
            assigneeName: r.assignee_name ?? null,
            createdBy: r.created_by,
            completed: r.completed,
            completedAt: r.completed_at ?? null,
            completedBy: r.completed_by ?? null,
            position: r.position ?? 0,
            createdAt: r.created_at,
            updatedAt: r.updated_at,
          }));
          set((state) => ({
            trips: state.trips.map((t) => (t.id === tripId ? { ...t, tasks } : t)),
          }));
        } catch (err) {
          console.error("[trips] fetchTasks error:", err);
        }
      },

      addTask: (tripId, task) => {
        set((state) => ({
          trips: state.trips.map((t) => {
            if (t.id !== tripId) return t;
            const tasks = t.tasks ?? [];
            if (tasks.some((existing) => existing.id === task.id)) {
              return {
                ...t,
                tasks: tasks.map((existing) => existing.id === task.id ? { ...existing, ...task } : existing),
              };
            }
            return { ...t, tasks: [...tasks, task] };
          }),
        }));
      },

      updateTask: (tripId, taskId, updates) => {
        set((state) => ({
          trips: state.trips.map((t) =>
            t.id === tripId
              ? {
                  ...t,
                  tasks: (t.tasks ?? []).map((task) =>
                    task.id === taskId ? { ...task, ...updates } : task
                  ),
                }
              : t
          ),
        }));
      },

      removeTask: (tripId, taskId) => {
        set((state) => ({
          trips: state.trips.map((t) =>
            t.id === tripId
              ? { ...t, tasks: (t.tasks ?? []).filter((task) => task.id !== taskId) }
              : t
          ),
        }));
      },

      // ── Activity Voting ──────────────────────────────────────────────────────

      voteActivity: (tripId, activityId, userId) => {
        set((state) => ({
          trips: state.trips.map((t) => {
            if (t.id !== tripId) return t;
            const voters = t.activityVotes?.[activityId] ?? [];
            if (voters.includes(userId)) return t;
            return { ...t, activityVotes: { ...t.activityVotes, [activityId]: [...voters, userId] } };
          }),
        }));
      },

      unvoteActivity: (tripId, activityId, userId) => {
        set((state) => ({
          trips: state.trips.map((t) => {
            if (t.id !== tripId) return t;
            const voters = (t.activityVotes?.[activityId] ?? []).filter((id) => id !== userId);
            return { ...t, activityVotes: { ...t.activityVotes, [activityId]: voters } };
          }),
        }));
      },

      setMemberActivitySelection: (tripId, userId, activityId, selected) => {
        set((state) => ({
          trips: state.trips.map((t) => {
            if (t.id !== tripId) return t;
            const route = t.route ?? {
              destination: "", points: [], totalDuration: "", description: "", memberSelections: {},
            };
            const current = route.memberSelections?.[userId] ?? [];
            const updated = selected
              ? (current.includes(activityId) ? current : [...current, activityId])
              : current.filter((id) => id !== activityId);
            return {
              ...t,
              route: {
                ...route,
                memberSelections: { ...(route.memberSelections ?? {}), [userId]: updated },
              },
            };
          }),
        }));
        const isGuest = getIsGuest();
        if (!isGuest) {
          // Use the atomic per-user endpoint to avoid overwriting other participants' selections
          api.patch(`/trips/${tripId}/route/selections`, { activityId, selected }).catch(console.error);
        }
      },

      setMemberTransportCost: (tripId, userId, cost) => {
        set((state) => ({
          trips: state.trips.map((t) =>
            t.id === tripId
              ? { ...t, memberTransportCosts: { ...(t.memberTransportCosts ?? {}), [userId]: cost } }
              : t
          ),
        }));
      },

      // ── Itinerary ────────────────────────────────────────────────────────────

      updateItinerary: (tripId, dayKey, activityIds) => {
        set((state) => ({
          trips: state.trips.map((t) =>
            t.id === tripId
              ? { ...t, itinerary: { ...t.itinerary, [dayKey]: activityIds } }
              : t
          ),
        }));
      },

      // ── Member Preferences ───────────────────────────────────────────────────

      updateMemberPreferences: (tripId, memberId, preferences) => {
        set((state) => ({
          trips: state.trips.map((t) =>
            t.id === tripId
              ? {
                  ...t,
                  members: t.members.map((m) =>
                    m.id === memberId ? { ...m, preferences } : m
                  ),
                }
              : t
          ),
        }));
      },

      // ── Live Locations ───────────────────────────────────────────────────────

      setLiveLocation: (tripId, loc) => {
        set((state) => ({
          trips: state.trips.map((t) => {
            if (t.id !== tripId) return t;
            const locs = (t.liveLocations ?? []).filter((l) => l.userId !== loc.userId);
            return { ...t, liveLocations: [...locs, loc] };
          }),
        }));
      },

      removeLiveLocation: (tripId, userId) => {
        set((state) => ({
          trips: state.trips.map((t) =>
            t.id === tripId
              ? { ...t, liveLocations: (t.liveLocations ?? []).filter((l) => l.userId !== userId) }
              : t
          ),
        }));
      },

      setLiveLocations: (tripId, locs) => {
        set((state) => ({
          trips: state.trips.map((t) => (t.id === tripId ? { ...t, liveLocations: locs } : t)),
        }));
      },

      // ── Getters ──────────────────────────────────────────────────────────────

      getActiveTrip: () => {
        const { trips, activeTrip } = get();
        return trips.find((t) => t.id === activeTrip) ?? null;
      },

      getTripById: (tripId) => {
        return get().trips.find((t) => t.id === tripId) ?? null;
      },

      selectUnreadCount: (userId) => {
        return get().trips.reduce(
          (count, trip) =>
            count + countUnreadMessages(trip.groupMessages, trip.lastReadMessageId, userId),
          0
        );
      },

      selectTripUnreadCount: (tripId, userId) => {
        const trip = get().trips.find((t) => t.id === tripId);
        if (!trip) return 0;
        return countUnreadMessages(trip.groupMessages, trip.lastReadMessageId, userId);
      },

      clearAuthTrips: () => {
        if (getIsGuest()) return;
        set({ trips: [], activeTrip: null });
      },
    }),
    {
      name: "vandrouka-trips",
      version: 3,
      migrate: (persistedState, version) => {
        if (!getIsGuest()) {
          return { trips: [], activeTrip: null };
        }
        const state = persistedState as { trips: Trip[] | null | undefined; activeTrip: string | null };
        const trips = Array.isArray(state.trips) ? state.trips : [];
        if (version < 3) {
          const sanitizedTrips = trips.map((t) => {
            const members = sanitizeTripMembers(t.members ?? []);
            return {
              ...t,
              members,
              participantIds: members.map((m) => m.id),
            };
          });
          return { ...state, trips: sanitizedTrips };
        }
        return { ...state, trips };
      },
      partialize: (state) =>
        getIsGuest()
          ? { trips: state.trips, activeTrip: state.activeTrip }
          : { trips: [], activeTrip: null },
      onRehydrateStorage: () => (state) => {
        if (!state || getIsGuest()) return;
        const trips = Array.isArray(state.trips) ? state.trips : [];
        const serverTrips = trips
          .filter((t) => Boolean(t.ownerId))
          .map((t) => {
            const members = sanitizeTripMembers(t.members ?? []);
            return { ...t, members, participantIds: members.map((m) => m.id) };
          });
        state.trips = serverTrips;
        if (state.activeTrip && !serverTrips.some((t) => t.id === state.activeTrip)) {
          state.activeTrip = serverTrips[0]?.id ?? null;
        }
      },
    }
  )
);
