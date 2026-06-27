import type { GroupMessage, Trip, TripMember } from "@/store/tripsStore";
import { ALESYA_ID, ALESYA_NAME } from "@/lib/alesyaMentions";
import {
  buildActivityGridCard,
  buildBudgetSplitCard,
  buildExcursionCard,
  buildHotelVoteCard,
  buildRestaurantPickCard,
} from "@/mocks/alesyaCardAssets";

export const MOCK_GROUP_TRIP_ID = "mock-group";
export const MOCK_SOLO_TRIP_ID = "mock-solo";

const MOCK_MEMBERS: TripMember[] = [
  {
    id: "member-anna",
    name: "Anna",
    email: "anna@example.com",
    role: "organizer",
    joinedAt: "2024-06-01T10:00:00.000Z",
    status: "ready",
    location: "Warsaw",
    avatar: "https://api.dicebear.com/7.x/avataaars/svg?seed=Anna",
  },
  {
    id: "member-david",
    name: "David",
    email: "david@example.com",
    role: "member",
    joinedAt: "2024-06-02T10:00:00.000Z",
    status: "adding_stops",
    location: "Berlin",
    avatar: "https://api.dicebear.com/7.x/avataaars/svg?seed=David",
  },
  {
    id: "member-elena",
    name: "Elena",
    email: "elena@example.com",
    role: "member",
    joinedAt: "2024-06-03T10:00:00.000Z",
    status: "pending_bookings",
    location: "London",
    avatar: "https://api.dicebear.com/7.x/avataaars/svg?seed=Elena",
  },
];

function ts(offsetMinutes: number): string {
  return new Date(Date.now() - offsetMinutes * 60_000).toISOString();
}

function buildGroupMessages(): GroupMessage[] {
  return [
    {
      id: "msg-1",
      userId: "member-anna",
      userName: "Anna",
      text: "Всем привет! Создала поездку — давайте спланируем лето в Минске 🇧🇾",
      timestamp: ts(180),
      type: "user",
      reactions: [{ emoji: "👋", userIds: ["member-david", "member-elena"] }],
    },
    {
      id: "msg-2",
      userId: "member-david",
      userName: "David",
      text: "Отлично! Хочу обязательно увидеть замки Мира и Несвижа.",
      timestamp: ts(170),
      type: "user",
    },
    {
      id: "msg-3",
      userId: ALESYA_ID,
      userName: ALESYA_NAME,
      text: "Привет! Я Алеся — помогу с маршрутом, отелями и бронированием. Тегайте меня через @Алеся",
      timestamp: ts(165),
      type: "ai",
    },
    {
      id: "msg-4",
      userId: "member-elena",
      userName: "Elena",
      text: "@Anna а отель где будем? Нужен центр, 4–5 звёзд.",
      timestamp: ts(120),
      type: "user",
    },
    {
      id: "msg-5",
      userId: ALESYA_ID,
      userName: ALESYA_NAME,
      text: "Подобрала три отеля в центре — с фото и ценами. Голосуйте!",
      timestamp: ts(90),
      type: "ai",
      attachments: [buildHotelVoteCard()],
    },
    {
      id: "msg-6",
      userId: "member-david",
      userName: "David",
      text: "Looks amazing! I'm in. What about the hotel near the center?",
      timestamp: ts(45),
      type: "user",
    },
    {
      id: "msg-7",
      userId: ALESYA_ID,
      userName: ALESYA_NAME,
      text: "Рекомендую полудневную экскурсию к замкам — отлично вписывается в маршрут.",
      timestamp: ts(30),
      type: "ai",
      attachments: [buildExcursionCard()],
    },
    {
      id: "msg-8",
      userId: ALESYA_ID,
      userName: ALESYA_NAME,
      text: "Учла диеты в подборке — вот рестораны на вечер в центре.",
      timestamp: ts(20),
      type: "ai",
      attachments: [buildRestaurantPickCard()],
    },
    {
      id: "msg-9",
      userId: ALESYA_ID,
      userName: ALESYA_NAME,
      text: "Черновик бюджета на 4 человек — можно скорректировать доли.",
      timestamp: ts(12),
      type: "ai",
      attachments: [buildBudgetSplitCard()],
    },
    {
      id: "msg-10",
      userId: ALESYA_ID,
      userName: ALESYA_NAME,
      text: "Идеи активностей, если останется свободный день:",
      timestamp: ts(5),
      type: "ai",
      attachments: [buildActivityGridCard()],
    },
  ];
}

function buildSoloMessages(): GroupMessage[] {
  return [
    {
      id: "solo-1",
      userId: ALESYA_ID,
      userName: ALESYA_NAME,
      text: "Привет! Я Алеся — ваш персональный гид. Расскажите, куда хотите поехать, или спросите @Алеся о маршруте.",
      timestamp: ts(60),
      type: "ai",
    },
  ];
}

export function getMockTripTemplate(tripId: string, mode: "solo" | "group"): Partial<Trip> {
  const isGroup = mode === "group";
  return {
    id: tripId,
    name: isGroup ? "Summer in Minsk" : "Solo Adventure",
    description: isGroup ? "Group trip to Belarus" : "Personal trip planning",
    startDate: "2026-07-08",
    endDate: "2026-07-24",
    workspaceMode: mode,
    members: isGroup ? MOCK_MEMBERS : [],
    groupMessages: isGroup ? buildGroupMessages() : buildSoloMessages(),
    totalBudget: isGroup ? 2400 : 0,
    route: isGroup
      ? {
          destination: "Minsk, Belarus",
          totalDuration: "7 days",
          description: "Summer group trip",
          points: [
            { name: "Minsk Old Town", description: "", estimatedTime: "1 day", coordinates: [27.5615, 53.9023] as [number, number], category: "sight" },
            { name: "Mir Castle", description: "", estimatedTime: "half day", coordinates: [26.4728, 53.4512] as [number, number], category: "sight" },
          ],
        }
      : null,
  };
}

export function resolveWorkspaceMode(tripId: string, existingMode?: "solo" | "group"): "solo" | "group" {
  if (tripId === MOCK_SOLO_TRIP_ID) return "solo";
  if (tripId === MOCK_GROUP_TRIP_ID) return "group";
  return existingMode ?? "group";
}

export function seedTripWorkspaceMock(
  tripId: string,
  updateTrip: (id: string, updates: Partial<Trip>) => Promise<void>,
  getTrip: () => Trip | null | undefined,
  createTripLocal?: (template: Partial<Trip>) => void
): void {
  const existing = getTrip();
  const mode = resolveWorkspaceMode(tripId, existing?.workspaceMode);

  if (!existing) {
    const template = getMockTripTemplate(tripId, mode);
    if (createTripLocal) {
      createTripLocal(template);
    }
    return;
  }

  if (existing.groupMessages.length > 0) return;

  const template = getMockTripTemplate(tripId, mode);
  void updateTrip(tripId, {
    name: existing.name || template.name!,
    startDate: existing.startDate ?? template.startDate,
    endDate: existing.endDate ?? template.endDate,
    workspaceMode: mode,
    members: template.members,
    groupMessages: template.groupMessages,
    route: existing.route ?? template.route ?? null,
    totalBudget: existing.totalBudget || template.totalBudget || 0,
  });
}

export const TRIP_WORKSPACE_SECTIONS = [
  "route",
  "locations",
  "budget",
  "calendar",
  "booking",
  "notes",
] as const;

export type TripWorkspaceSection = (typeof TRIP_WORKSPACE_SECTIONS)[number];
