import { ALESYA_IMAGES } from "@/mocks/alesyaCardAssets";

export type CalendarEventType = "flight" | "hotel" | "activity";

export interface CalendarEvent {
  id: string;
  type: CalendarEventType;
  date: string;
  tagKey: string;
  tagFallback: string;
  titleKey: string;
  titleFallback: string;
  lines: { key: string; fallback: string }[];
  image?: string;
}

export interface CalendarDay {
  date: string;
  isHighlighted?: boolean;
  emptyState?: "noPlans" | "add";
  events: CalendarEvent[];
  alesyaHint?: { key: string; fallback: string };
}

export const MOCK_CALENDAR_WEEK_START = "2024-07-15";

export const MOCK_CALENDAR_DAYS: CalendarDay[] = [
  {
    date: "2024-07-15",
    events: [
      {
        id: "evt-group-call",
        type: "activity",
        date: "2024-07-15",
        tagKey: "tripWorkspace.calendar.tags.activity",
        tagFallback: "Activity",
        titleKey: "tripWorkspace.calendar.events.groupCall.title",
        titleFallback: "Group sync call",
        lines: [{ key: "tripWorkspace.calendar.events.groupCall.time", fallback: "6:00 PM • Zoom" }],
      },
      {
        id: "evt-packing",
        type: "activity",
        date: "2024-07-15",
        tagKey: "tripWorkspace.calendar.tags.activity",
        tagFallback: "Activity",
        titleKey: "tripWorkspace.calendar.events.packing.title",
        titleFallback: "Final packing",
        lines: [{ key: "tripWorkspace.calendar.events.packing.time", fallback: "8:00 PM • Checklist" }],
      },
    ],
  },
  {
    date: "2024-07-16",
    isHighlighted: true,
    events: [
      {
        id: "evt-flight",
        type: "flight",
        date: "2024-07-16",
        tagKey: "tripWorkspace.calendar.tags.flight",
        tagFallback: "Flight",
        titleKey: "tripWorkspace.calendar.events.flight.title",
        titleFallback: "WAW → MSQ",
        lines: [
          { key: "tripWorkspace.calendar.events.flight.time", fallback: "08:30 AM – 10:45 AM" },
          { key: "tripWorkspace.calendar.events.flight.details", fallback: "LO 705 • Seat 12A" },
        ],
      },
      {
        id: "evt-hotel",
        type: "hotel",
        date: "2024-07-16",
        tagKey: "tripWorkspace.calendar.tags.hotel",
        tagFallback: "Hotel",
        titleKey: "tripWorkspace.calendar.events.hotel.title",
        titleFallback: "Check-in: DoubleTree",
        lines: [{ key: "tripWorkspace.calendar.events.hotel.time", fallback: "2:00 PM" }],
      },
      {
        id: "evt-welcome-dinner",
        type: "activity",
        date: "2024-07-16",
        tagKey: "tripWorkspace.calendar.tags.activity",
        tagFallback: "Activity",
        titleKey: "tripWorkspace.calendar.events.welcomeDinner.title",
        titleFallback: "Welcome dinner at Kamyanitsa",
        lines: [{ key: "tripWorkspace.calendar.events.welcomeDinner.time", fallback: "7:30 PM • 6 guests" }],
        image: ALESYA_IMAGES.draniki,
      },
    ],
  },
  {
    date: "2024-07-17",
    events: [
      {
        id: "evt-library",
        type: "activity",
        date: "2024-07-17",
        tagKey: "tripWorkspace.calendar.tags.activity",
        tagFallback: "Activity",
        titleKey: "tripWorkspace.calendar.events.library.title",
        titleFallback: "National Library Tour",
        lines: [{ key: "tripWorkspace.calendar.events.library.time", fallback: "10:00 AM – 12:00 PM" }],
        image: ALESYA_IMAGES.minsk,
      },
      {
        id: "evt-lunch-draniki",
        type: "activity",
        date: "2024-07-17",
        tagKey: "tripWorkspace.calendar.tags.activity",
        tagFallback: "Activity",
        titleKey: "tripWorkspace.calendar.events.lunchDraniki.title",
        titleFallback: "Lunch: draniki & kolduny",
        lines: [{ key: "tripWorkspace.calendar.events.lunchDraniki.time", fallback: "12:30 PM • Vasilki" }],
        image: ALESYA_IMAGES.draniki,
      },
      {
        id: "evt-upper-town",
        type: "activity",
        date: "2024-07-17",
        tagKey: "tripWorkspace.calendar.tags.activity",
        tagFallback: "Activity",
        titleKey: "tripWorkspace.calendar.events.upperTown.title",
        titleFallback: "Upper Town walk",
        lines: [{ key: "tripWorkspace.calendar.events.upperTown.time", fallback: "6:00 PM – 8:00 PM" }],
        image: ALESYA_IMAGES.minsk,
      },
    ],
  },
  {
    date: "2024-07-18",
    events: [
      {
        id: "evt-bus-mir",
        type: "activity",
        date: "2024-07-18",
        tagKey: "tripWorkspace.calendar.tags.activity",
        tagFallback: "Activity",
        titleKey: "tripWorkspace.calendar.events.busMir.title",
        titleFallback: "Bus to Mir",
        lines: [{ key: "tripWorkspace.calendar.events.busMir.time", fallback: "8:00 AM • Gate 4" }],
        image: ALESYA_IMAGES.train,
      },
      {
        id: "evt-mir-castle",
        type: "activity",
        date: "2024-07-18",
        tagKey: "tripWorkspace.calendar.tags.activity",
        tagFallback: "Activity",
        titleKey: "tripWorkspace.calendar.events.mirCastle.title",
        titleFallback: "Mir Castle tour",
        lines: [
          { key: "tripWorkspace.calendar.events.mirCastle.time", fallback: "10:00 AM – 2:00 PM" },
          { key: "tripWorkspace.calendar.events.mirCastle.details", fallback: "Tickets booked • UNESCO" },
        ],
        image: ALESYA_IMAGES.castle,
      },
      {
        id: "evt-return-minsk",
        type: "activity",
        date: "2024-07-18",
        tagKey: "tripWorkspace.calendar.tags.activity",
        tagFallback: "Activity",
        titleKey: "tripWorkspace.calendar.events.returnMinsk.title",
        titleFallback: "Return to Minsk",
        lines: [{ key: "tripWorkspace.calendar.events.returnMinsk.time", fallback: "5:00 PM • Hotel shuttle" }],
      },
    ],
  },
  {
    date: "2024-07-19",
    events: [
      {
        id: "evt-nesvizh",
        type: "activity",
        date: "2024-07-19",
        tagKey: "tripWorkspace.calendar.tags.activity",
        tagFallback: "Activity",
        titleKey: "tripWorkspace.calendar.events.nesvizh.title",
        titleFallback: "Nesvizh Palace",
        lines: [
          { key: "tripWorkspace.calendar.events.nesvizh.time", fallback: "9:00 AM – 1:00 PM" },
          { key: "tripWorkspace.calendar.events.nesvizh.details", fallback: "Park & palace tour" },
        ],
        image: ALESYA_IMAGES.castle,
      },
      {
        id: "evt-braslav",
        type: "activity",
        date: "2024-07-19",
        tagKey: "tripWorkspace.calendar.tags.activity",
        tagFallback: "Activity",
        titleKey: "tripWorkspace.calendar.events.braslav.title",
        titleFallback: "Braslav Lakes",
        lines: [{ key: "tripWorkspace.calendar.events.braslav.time", fallback: "3:00 PM – 6:00 PM" }],
        image: ALESYA_IMAGES.lake,
      },
      {
        id: "evt-lakes-dinner",
        type: "activity",
        date: "2024-07-19",
        tagKey: "tripWorkspace.calendar.tags.activity",
        tagFallback: "Activity",
        titleKey: "tripWorkspace.calendar.events.lakesDinner.title",
        titleFallback: "Dinner by the lake",
        lines: [{ key: "tripWorkspace.calendar.events.lakesDinner.time", fallback: "7:30 PM • Fish menu" }],
        image: ALESYA_IMAGES.lake,
      },
    ],
  },
  {
    date: "2024-07-20",
    events: [
      {
        id: "evt-museum",
        type: "activity",
        date: "2024-07-20",
        tagKey: "tripWorkspace.calendar.tags.activity",
        tagFallback: "Activity",
        titleKey: "tripWorkspace.calendar.events.museum.title",
        titleFallback: "Great Patriotic War Museum",
        lines: [{ key: "tripWorkspace.calendar.events.museum.time", fallback: "11:00 AM – 1:30 PM" }],
        image: ALESYA_IMAGES.museum,
      },
      {
        id: "evt-brewery",
        type: "activity",
        date: "2024-07-20",
        tagKey: "tripWorkspace.calendar.tags.activity",
        tagFallback: "Activity",
        titleKey: "tripWorkspace.calendar.events.brewery.title",
        titleFallback: "Alivaria brewery tour",
        lines: [{ key: "tripWorkspace.calendar.events.brewery.time", fallback: "4:00 PM • Tasting included" }],
        image: ALESYA_IMAGES.brewery,
      },
      {
        id: "evt-farewell",
        type: "activity",
        date: "2024-07-20",
        tagKey: "tripWorkspace.calendar.tags.activity",
        tagFallback: "Activity",
        titleKey: "tripWorkspace.calendar.events.farewell.title",
        titleFallback: "Farewell dinner",
        lines: [{ key: "tripWorkspace.calendar.events.farewell.time", fallback: "8:00 PM • Full group" }],
        image: ALESYA_IMAGES.draniki,
      },
    ],
  },
  {
    date: "2024-07-21",
    events: [
      {
        id: "evt-checkout",
        type: "hotel",
        date: "2024-07-21",
        tagKey: "tripWorkspace.calendar.tags.hotel",
        tagFallback: "Hotel",
        titleKey: "tripWorkspace.calendar.events.checkout.title",
        titleFallback: "Check-out: DoubleTree",
        lines: [{ key: "tripWorkspace.calendar.events.checkout.time", fallback: "11:00 AM" }],
      },
      {
        id: "evt-return-flight",
        type: "flight",
        date: "2024-07-21",
        tagKey: "tripWorkspace.calendar.tags.flight",
        tagFallback: "Flight",
        titleKey: "tripWorkspace.calendar.events.returnFlight.title",
        titleFallback: "MSQ → WAW",
        lines: [
          { key: "tripWorkspace.calendar.events.returnFlight.time", fallback: "2:20 PM – 2:55 PM" },
          { key: "tripWorkspace.calendar.events.returnFlight.details", fallback: "LO 708 • Seat 14C" },
        ],
      },
    ],
    alesyaHint: {
      key: "tripWorkspace.calendar.dinnerHint",
      fallback: "Dinner ideas near DoubleTree?",
    },
  },
];
