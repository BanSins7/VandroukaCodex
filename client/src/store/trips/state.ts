import type { StoreApi } from "zustand";
import type { TravelRoute } from "../../lib/ai";
import type { GroupMessage, LiveLocation, MemberPreferences, Trip, TripBooking, TripTask } from "../../types/trip";
import type { TripCreationState } from "../../types/tripCreationState";

export interface TripsState {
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
  setRoute: (tripId: string, route: TravelRoute | null) => void;

  // Group Chat
  addGroupMessage: (tripId: string, message: GroupMessage) => void;
  updateGroupMessage: (tripId: string, messageId: string, updates: Partial<GroupMessage>) => void;
  fetchGroupMessages: (tripId: string) => Promise<void>;
  loadMoreGroupMessages: (tripId: string) => Promise<boolean>;
  markChatRead: (tripId: string, lastReadMessageId: string) => Promise<void>;
  removeGroupMessage: (tripId: string, messageId: string) => void;
  prependGroupMessages: (tripId: string, messages: GroupMessage[], nextCursor: string | null) => void;

  // Members
  removeMember: (tripId: string, memberId: string) => Promise<void>;
  removePendingInvite: (tripId: string, inviteIdOrEmail: string) => Promise<void>;
  sendInvites: (tripId: string, emails: string[]) => Promise<void>;
  createInviteLink: (tripId: string) => Promise<string>;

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

  // Member preferences
  updateMemberPreferences: (tripId: string, memberId: string, preferences: MemberPreferences) => void;

  // Live locations (WS-only, not persisted)
  setLiveLocation: (tripId: string, loc: LiveLocation) => void;
  removeLiveLocation: (tripId: string, userId: string) => void;
  setLiveLocations: (tripId: string, locs: LiveLocation[]) => void;

  // Getters
  getTripById: (tripId: string) => Trip | null;
  selectTripUnreadCount: (tripId: string, userId: string | undefined) => number;

  /** Drop stale local/mock trips after auth — server is source of truth. */
  clearAuthTrips: () => void;
}

/** One group of the store's actions; tripsStore.ts puts the groups together. */
export type TripsSlice<Action extends keyof TripsState> = (
  set: StoreApi<TripsState>["setState"],
  get: StoreApi<TripsState>["getState"],
) => Pick<TripsState, Action>;
