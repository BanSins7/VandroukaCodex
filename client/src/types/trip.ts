/** A trip as the browser keeps it: members, chat, bookings, tasks and route. */
import type { TravelRoute } from "../lib/ai";
import type { TripCreationState } from "./tripCreationState";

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
