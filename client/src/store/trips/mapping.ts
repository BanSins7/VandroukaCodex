/** API responses turned into the browser's trip. */
import { toDateInputValue } from "../../lib/dateUtils";
import { sanitizeTripMembers } from "../../lib/tripMembers";
import type { ChatMessage, ChatAttachment, GroupMessage, Poll, Trip, TripMember } from "../../types/trip";

export const WELCOME_MESSAGE: ChatMessage = {
  id: "welcome",
  role: "assistant",
  content: `Привет! 👋 Я **Алеся, AI-гид BELTRIP** по Беларуси.\n\nОтвечу на вопросы о вашем текущем маршруте, местах и логистике поездки.\n\nУпомяните @Алесю в чате, когда понадобится туристическая справка или совет по текущему плану. 🗺️`,
  at: Date.now(),
};

export function mapApiMember(m: Record<string, unknown>) {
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

export function mapApiMessage(m: Record<string, unknown>): GroupMessage {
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
export function mergeGroupMessages(server: GroupMessage[], existing: GroupMessage[]): GroupMessage[] {
  const byId = new Map<string, GroupMessage>();
  for (const message of server) byId.set(message.id, message);
  for (const message of existing) {
    if (!byId.has(message.id)) byId.set(message.id, message);
  }
  return Array.from(byId.values()).sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
  );
}

export function mapApiTrip(apiTrip: any): Trip {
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
