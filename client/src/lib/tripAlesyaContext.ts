import type { TFunction } from "i18next";
import { stripLocaleFromPath } from "@/i18n/locales";

export type TripWorkspaceSection =
  | "chat"
  | "group"
  | "route"
  | "locations"
  | "budget"
  | "calendar"
  | "booking"
  | "notes"
  | "settings";

export interface AlesyaSpotlight {
  id: string;
  target: string;
  labelKey: string;
  hintKey: string;
}

export interface TripAlesyaSectionContext {
  section: TripWorkspaceSection;
  titleKey: string;
  titleFallback: string;
  welcomeKey: string;
  welcomeFallback: string;
  spotlights: AlesyaSpotlight[];
  quickPrompts: { key: string; spotlightId?: string }[];
  /** Section description for AI context — what can AI see and do here */
  aiContextHint: string;
}

const SECTION_SPOTLIGHTS: Record<Exclude<TripWorkspaceSection, "chat">, AlesyaSpotlight[]> = {
  group: [
    {
      id: "group-invite",
      target: '[data-alesya-target="group-invite"]',
      labelKey: "tripWorkspace.assistant.spots.groupInvite",
      hintKey: "tripWorkspace.assistant.hints.groupInvite",
    },
    {
      id: "group-members",
      target: '[data-alesya-target="group-members"]',
      labelKey: "tripWorkspace.assistant.spots.groupMembers",
      hintKey: "tripWorkspace.assistant.hints.groupMembers",
    },
  ],
  route: [
    {
      id: "route-timeline",
      target: '[data-alesya-target="route-timeline"]',
      labelKey: "tripWorkspace.assistant.spots.routeTimeline",
      hintKey: "tripWorkspace.assistant.hints.routeTimeline",
    },
    {
      id: "route-map",
      target: '[data-alesya-target="route-map"]',
      labelKey: "tripWorkspace.assistant.spots.routeMap",
      hintKey: "tripWorkspace.assistant.hints.routeMap",
    },
    {
      id: "route-add",
      target: '[data-alesya-target="route-add-stop"]',
      labelKey: "tripWorkspace.assistant.spots.routeAdd",
      hintKey: "tripWorkspace.assistant.hints.routeAdd",
    },
  ],
  locations: [
    {
      id: "locations-search",
      target: '[data-alesya-target="locations-search"]',
      labelKey: "tripWorkspace.assistant.spots.locationsSearch",
      hintKey: "tripWorkspace.assistant.hints.locationsSearch",
    },
    {
      id: "locations-add",
      target: '[data-alesya-target="locations-add"]',
      labelKey: "tripWorkspace.assistant.spots.locationsAdd",
      hintKey: "tripWorkspace.assistant.hints.locationsAdd",
    },
  ],
  budget: [
    {
      id: "budget-total",
      target: '[data-alesya-target="budget-total"]',
      labelKey: "tripWorkspace.assistant.spots.budgetTotal",
      hintKey: "tripWorkspace.assistant.hints.budgetTotal",
    },
    {
      id: "budget-add",
      target: '[data-alesya-target="budget-add"]',
      labelKey: "tripWorkspace.assistant.spots.budgetAdd",
      hintKey: "tripWorkspace.assistant.hints.budgetAdd",
    },
  ],
  calendar: [
    {
      id: "calendar-grid",
      target: '[data-alesya-target="calendar-grid"]',
      labelKey: "tripWorkspace.assistant.spots.calendarGrid",
      hintKey: "tripWorkspace.assistant.hints.calendarGrid",
    },
    {
      id: "calendar-nav",
      target: '[data-alesya-target="calendar-nav"]',
      labelKey: "tripWorkspace.assistant.spots.calendarNav",
      hintKey: "tripWorkspace.assistant.hints.calendarNav",
    },
  ],
  booking: [
    {
      id: "booking-search",
      target: '[data-alesya-target="booking-search"]',
      labelKey: "tripWorkspace.assistant.spots.bookingSearch",
      hintKey: "tripWorkspace.assistant.hints.bookingSearch",
    },
    {
      id: "booking-saved",
      target: '[data-alesya-target="booking-saved"]',
      labelKey: "tripWorkspace.assistant.spots.bookingSaved",
      hintKey: "tripWorkspace.assistant.hints.bookingSaved",
    },
  ],
  notes: [
    {
      id: "notes-list",
      target: '[data-alesya-target="notes-list"]',
      labelKey: "tripWorkspace.assistant.spots.notesList",
      hintKey: "tripWorkspace.assistant.hints.notesList",
    },
    {
      id: "notes-create",
      target: '[data-alesya-target="notes-create"]',
      labelKey: "tripWorkspace.assistant.spots.notesCreate",
      hintKey: "tripWorkspace.assistant.hints.notesCreate",
    },
  ],
  settings: [
    {
      id: "settings-save",
      target: '[data-alesya-target="settings-save"]',
      labelKey: "tripWorkspace.assistant.spots.settingsSave",
      hintKey: "tripWorkspace.assistant.hints.settingsSave",
    },
    {
      id: "settings-members",
      target: '[data-alesya-target="settings-members"]',
      labelKey: "tripWorkspace.assistant.spots.settingsMembers",
      hintKey: "tripWorkspace.assistant.hints.settingsMembers",
    },
  ],
};

const AI_CONTEXT_HINTS: Record<Exclude<TripWorkspaceSection, "chat">, string> = {
  group: "Раздел «Группа»: показывает список участников и кнопку приглашения. Алеся может подсветить элементы интерфейса и ответить на вопросы про состав группы.",
  route: "Раздел «Маршрут»: показывает ленту остановок по дням, карту с точками, кнопку «Добавить остановку». Алеся может добавить остановку в маршрут через ACTION add-stop.",
  locations: "Раздел «Локации»: каталог мест Беларуси с поиском и категориями. Можно добавить локацию в маршрут. Алеся может предложить места из каталога.",
  budget: "Раздел «Бюджет»: показывает общий бюджет, категории расходов, добавление трат. Алеся может установить бюджет через ACTION set-budget.",
  calendar: "Раздел «Календарь»: недельная сетка событий с перетаскиванием, навигация по неделям.",
  booking: "Раздел «Бронирование»: поиск билетов через Яндекс Расписания, сохранённые билеты.",
  notes: "Раздел «Заметки»: общие чек-листы группы, команды / для Алеси.",
  settings: "Раздел «Настройки»: название, даты, направление, участники, заметка организатора.",
};

export function getTripSectionFromPath(pathname: string, tripId: string): TripWorkspaceSection {
  const path = stripLocaleFromPath(pathname);
  const base = `/dashboard/trip/${tripId}`;
  if (path === base || path === `${base}/`) return "chat";
  if (path.endsWith("/group")) return "group";
  if (path.endsWith("/route")) return "route";
  if (path.endsWith("/locations")) return "locations";
  if (path.endsWith("/budget")) return "budget";
  if (path.endsWith("/calendar")) return "calendar";
  if (path.endsWith("/booking")) return "booking";
  if (path.endsWith("/notes")) return "notes";
  if (path.endsWith("/settings")) return "settings";
  return "chat";
}

export function getTripAlesyaContext(
  section: TripWorkspaceSection,
  tripName: string,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  t: TFunction
): TripAlesyaSectionContext | null {
  if (section === "chat") return null;

  const spotlights = SECTION_SPOTLIGHTS[section];
  const titleFallbacks: Record<Exclude<TripWorkspaceSection, "chat">, string> = {
    group: "Группа",
    route: "Маршрут",
    locations: "Локации",
    budget: "Бюджет",
    calendar: "Календарь",
    booking: "Бронирование",
    notes: "Заметки",
    settings: "Настройки",
  };

  const welcomeFallbacks: Record<Exclude<TripWorkspaceSection, "chat">, string> = {
    group: `Вы в разделе «Группа» поездки «${tripName}». Помогу пригласить участников и разобраться со статусами.`,
    route: `Это план маршрута «${tripName}». Покажу остановки, карту, могу добавить новое место — просто скажите «добавь Мирский замок».`,
    locations: `Каталог локаций для «${tripName}». Подскажу, как искать и добавлять в маршрут.`,
    budget: `Бюджет поездки «${tripName}». Могу установить лимит или добавить расход — просто скажите.`,
    calendar: `Календарь «${tripName}». Расскажу про события, переносы и план на неделю.`,
    booking: `Бронирование для «${tripName}». Помогу найти билеты и использовать уже купленные.`,
    notes: `Заметки «${tripName}». Покажу списки, команды / и совместное редактирование.`,
    settings: `Настройки «${tripName}». Здесь меняют название, даты, направление и управляют участниками.`,
  };

  const quickBySection: Record<Exclude<TripWorkspaceSection, "chat">, TripAlesyaSectionContext["quickPrompts"]> = {
    group: [
      { key: "tripWorkspace.assistant.prompts.howInvite", spotlightId: "group-invite" },
      { key: "tripWorkspace.assistant.prompts.whatHere" },
    ],
    route: [
      { key: "tripWorkspace.assistant.prompts.showMap", spotlightId: "route-map" },
      { key: "tripWorkspace.assistant.prompts.addStop", spotlightId: "route-add" },
    ],
    locations: [
      { key: "tripWorkspace.assistant.prompts.findFood" },
      { key: "tripWorkspace.assistant.prompts.addRoute", spotlightId: "locations-add" },
    ],
    budget: [
      { key: "tripWorkspace.assistant.prompts.splitBudget" },
      { key: "tripWorkspace.assistant.prompts.addExpense", spotlightId: "budget-add" },
    ],
    calendar: [
      { key: "tripWorkspace.assistant.prompts.moveEvent", spotlightId: "calendar-grid" },
      { key: "tripWorkspace.assistant.prompts.weekNav", spotlightId: "calendar-nav" },
    ],
    booking: [
      { key: "tripWorkspace.assistant.prompts.findTrain" },
      { key: "tripWorkspace.assistant.prompts.savedTickets", spotlightId: "booking-saved" },
    ],
    notes: [
      { key: "tripWorkspace.assistant.prompts.slashCommands", spotlightId: "notes-create" },
      { key: "tripWorkspace.assistant.prompts.newNote", spotlightId: "notes-create" },
    ],
    settings: [
      { key: "tripWorkspace.assistant.prompts.editDates", spotlightId: "settings-save" },
      { key: "tripWorkspace.assistant.prompts.inviteFriends", spotlightId: "settings-members" },
    ],
  };

  return {
    section,
    titleKey: `tripWorkspace.nav.${section}`,
    titleFallback: titleFallbacks[section],
    welcomeKey: `tripWorkspace.assistant.welcome.${section}`,
    welcomeFallback: welcomeFallbacks[section],
    spotlights,
    quickPrompts: quickBySection[section],
    aiContextHint: AI_CONTEXT_HINTS[section],
  };
}

export function clearAlesyaSpotlights() {
  document.querySelectorAll("[data-alesya-active]").forEach((el) => {
    el.removeAttribute("data-alesya-active");
  });
}

export function applyAlesyaSpotlight(spot: AlesyaSpotlight): boolean {
  clearAlesyaSpotlights();
  const el = document.querySelector(spot.target);
  if (!el) return false;
  el.setAttribute("data-alesya-active", "true");
  el.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
  return true;
}

export function findSpotlight(context: TripAlesyaSectionContext, id: string): AlesyaSpotlight | undefined {
  return context.spotlights.find((s) => s.id === id);
}

export function buildContextualReply(
  query: string,
  context: TripAlesyaSectionContext,
  t: TFunction
): { text: string; spotlightId?: string } {
  const q = query.toLowerCase();

  for (const spot of context.spotlights) {
    const label = t(spot.labelKey).toLowerCase();
    if (q.includes(label) || q.includes(spot.id.split("-").pop() ?? "")) {
      return {
        text: t(spot.hintKey),
        spotlightId: spot.id,
      };
    }
  }

  if (/покаж|где|highlight|show|найди|откр/.test(q)) {
    const first = context.spotlights[0];
    if (first) {
      return {
        text: t("tripWorkspace.assistant.showingSpot", {
          label: t(first.labelKey),
        }),
        spotlightId: first.id,
      };
    }
  }

  if (/приглас|invite|групп|участник/.test(q) && context.section === "group") {
    return {
      text: t("tripWorkspace.assistant.hints.groupInvite"),
      spotlightId: "group-invite",
    };
  }

  if (/маршрут|останов|карт|route|map/.test(q) && context.section === "route") {
    return {
      text: t("tripWorkspace.assistant.hints.routeTimeline"),
      spotlightId: "route-timeline",
    };
  }

  if (/бюджет|budget|расход|деньг/.test(q)) {
    return {
      text: t("tripWorkspace.assistant.hints.budgetTotal"),
      spotlightId: "budget-total",
    };
  }

  if (/билет|booking|поезд|train|рейс|flight/.test(q)) {
    return {
      text: t("tripWorkspace.assistant.hints.bookingSearch"),
      spotlightId: "booking-search",
    };
  }

  if (/замет|note|\/|slash|команд/.test(q)) {
    return {
      text: t("tripWorkspace.assistant.hints.notesCreate"),
      spotlightId: "notes-create",
    };
  }

  if (/календар|calendar|событи|event/.test(q)) {
    return {
      text: t("tripWorkspace.assistant.hints.calendarGrid"),
      spotlightId: "calendar-grid",
    };
  }

  if (/локац|мест|locations|каталог/.test(q)) {
    return {
      text: t("tripWorkspace.assistant.hints.locationsSearch"),
      spotlightId: "locations-search",
    };
  }

  return {
    text: t(
      "tripWorkspace.assistant.defaultReply", { section: t(context.titleKey, context.titleFallback) }
    ),
  };
}
