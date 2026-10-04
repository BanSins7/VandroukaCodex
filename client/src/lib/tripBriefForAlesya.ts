import type { Trip } from "@/store/tripsStore";

const GOAL_LABELS: Record<string, string> = {
  culture: "культура и история",
  castles: "замки и усадьбы",
  nature: "природа",
  gastro: "еда и гастрономия",
  active: "активный отдых",
  family: "семейный отдых",
  // Legacy aliases kept for old trips created before the current onboarding taxonomy.
  food: "еда и гастрономия",
  adventure: "активный отдых",
  relax: "спокойный отдых",
};

function stopName(stop: unknown): string | null {
  if (!stop || typeof stop !== "object") return null;
  const s = stop as { name?: string; title?: string; label?: string };
  return s.name ?? s.title ?? s.label ?? null;
}

function formatDates(trip: Trip): string | null {
  if (trip.startDate && trip.endDate) return `${trip.startDate} — ${trip.endDate}`;
  if (trip.startDate) return `с ${trip.startDate}`;
  const cs = trip.creationState?.travelDates;
  if (cs?.departureDate && cs?.returnDate) {
    return `${cs.departureDate} — ${cs.returnDate}${cs.flexibleDates ? " (гибкие даты)" : ""}`;
  }
  return null;
}

function tripNights(trip: Trip): number | null {
  const start = trip.startDate ?? trip.creationState?.travelDates?.departureDate ?? trip.creationState?.travelDates?.startDate;
  const end = trip.endDate ?? trip.creationState?.travelDates?.returnDate ?? trip.creationState?.travelDates?.endDate;
  if (!start || !end || !/^\d{4}-\d{2}-\d{2}/.test(start) || !/^\d{4}-\d{2}-\d{2}/.test(end)) return null;
  const startTime = new Date(`${start.slice(0, 10)}T00:00:00`).getTime();
  const endTime = new Date(`${end.slice(0, 10)}T00:00:00`).getTime();
  if (!Number.isFinite(startTime) || !Number.isFinite(endTime) || endTime < startTime) return null;
  return Math.max(0, Math.round((endTime - startTime) / 86_400_000));
}

function collectRouteStops(trip: Trip): string[] {
  const names: string[] = [];
  for (const p of trip.route?.points ?? []) {
    if (p.name?.trim()) names.push(p.name.trim());
  }
  for (const p of trip.routePoints ?? []) {
    if (p.name?.trim() && !names.includes(p.name.trim())) names.push(p.name.trim());
  }
  for (const stop of trip.creationState?.routePlanning?.selectedRouteStops ?? []) {
    const name = stopName(stop);
    if (name && !names.includes(name)) names.push(name);
  }
  return names.slice(0, 15);
}

function tripBudgetCurrency(trip: Trip): string {
  return trip.creationState?.budgetCurrency ?? trip.currency ?? "BYN";
}

export function buildTripBriefForAlesya(trip: Trip): string {
  const lines: string[] = [];
  const cs = trip.creationState;

  lines.push(`Название: «${trip.name}»`);
  if (trip.description?.trim()) lines.push(`Описание: ${trip.description.trim()}`);
  if (trip.note?.trim()) lines.push(`Заметка организатора: ${trip.note.trim()}`);

  const dates = formatDates(trip);
  if (dates) lines.push(`Даты: ${dates}`);
  const nights = tripNights(trip);
  if (nights != null) lines.push(`Ночей в поездке: ${nights}`);

  const departure =
    cs?.departureLocation?.label?.trim() ||
    cs?.departureLocation?.city?.trim() ||
    null;
  if (departure) {
    const lat = cs?.departureLocation?.lat;
    const lng = cs?.departureLocation?.lng;
    const coords = lat != null && lng != null ? ` (${lat}, ${lng})` : "";
    lines.push(`Отправление / база: ${departure}${coords}`);
  }

  const destination = trip.route?.destination?.trim();
  if (destination) lines.push(`Маршрут (итог): ${destination}`);

  const stops = collectRouteStops(trip);
  if (stops.length) lines.push(`Точки маршрута: ${stops.join(" → ")}`);

  const goals = (cs?.selectedTripGoals?.length ? cs.selectedTripGoals : cs?.selectedTripGoal ? [cs.selectedTripGoal] : [])
    .map((goal) => GOAL_LABELS[goal] ?? goal)
    .filter((goal, index, all) => Boolean(goal) && all.indexOf(goal) === index);
  const customGoal = cs?.customTripGoal?.trim();
  if (goals.length) lines.push(`Интересы и категории поездки: ${goals.join(", ")}`);
  if (customGoal) lines.push(`Свои пожелания пользователя: ${customGoal}`);

  const members = trip.members?.map((m) => m.name).filter(Boolean) ?? [];
  const groupSize = Math.max(members.length, trip.participantIds?.length ?? 0, 1);
  lines.push(
    members.length
      ? `Участники (${groupSize}): ${members.join(", ")}`
      : `Участников в группе: ${groupSize}`
  );

  const budgetCurrency = tripBudgetCurrency(trip);
  if (cs?.budgetAmount) {
    lines.push(`Бюджет (план): ~${cs.budgetAmount} ${budgetCurrency}`);
  } else if (trip.totalBudget > 0) {
    lines.push(`Бюджет (учёт): ${trip.totalBudget} ${budgetCurrency}`);
  }
  if (cs?.budgetAllocation) {
    lines.push(
      `Распределение бюджета: транспорт ${cs.budgetAllocation.transport}%, проживание ${cs.budgetAllocation.stay}%, еда ${cs.budgetAllocation.food}%, активности ${cs.budgetAllocation.fun}%`
    );
  }
  lines.push(
    "Правило для жилья и еды: без подтверждённой брони или каталожного места не выдумывай названия отелей/ресторанов и цены; называй это выбором пользователя или оценкой."
  );

  if (cs?.transport?.preferredTransport) {
    lines.push(`Предпочитаемый транспорт: ${cs.transport.preferredTransport}`);
  }

  const bookings = trip.bookings ?? [];
  if (bookings.length) {
    const statusLabels: Record<string, string> = { confirmed: "подтв.", pending: "ожид.", cancelled: "отмен." };
    const items = bookings.slice(0, 8).map((b) =>
      `${b.title} (${b.type}, ${b.amount} ${b.currency}, ${statusLabels[b.status] ?? b.status})`
    );
    lines.push(`Бронирования: ${items.join("; ")}`);
  }

  const openTasks = (trip.tasks ?? []).filter((t) => !t.completed);
  if (openTasks.length) {
    lines.push(
      `Открытые задачи: ${openTasks.slice(0, 5).map((t) => t.title).join("; ")}`
    );
  }

  if (cs?.step && cs.step !== "placeholder") {
    lines.push(`Этап планирования (wizard): ${cs.step}`);
  }

  return lines.join("\n");
}

export function buildTripSummaryFallback(trip: Trip): string {
  const cs = trip.creationState;
  const stops = collectRouteStops(trip);
  const dates = formatDates(trip);
  const members = trip.members?.map((m) => m.name).filter(Boolean) ?? [];
  const groupSize = Math.max(members.length, trip.participantIds?.length ?? 0, 1);
  const customGoal = cs?.customTripGoal?.trim();
  const selectedGoals = (cs?.selectedTripGoals?.length ? cs.selectedTripGoals : cs?.selectedTripGoal ? [cs.selectedTripGoal] : [])
    .map((item) => GOAL_LABELS[item] ?? item)
    .filter((item, index, all) => Boolean(item) && all.indexOf(item) === index);
  const goal = selectedGoals.length || customGoal
    ? [selectedGoals.join(", "), customGoal].filter(Boolean).join(" · ")
    : null;

  const lines: string[] = [`### ${trip.name}`, ""];

  if (cs?.departureLocation?.label) {
    lines.push(`**Откуда:** ${cs.departureLocation.label}`);
  }
  if (trip.route?.destination) {
    lines.push(`**Маршрут:** ${trip.route.destination}`);
  }
  if (goal) lines.push(`**Цель:** ${goal}`);
  if (dates) lines.push(`**Даты:** ${dates}`);

  lines.push(
    members.length
      ? `**Группа:** ${members.join(", ")} (${groupSize} чел.)`
      : `**Группа:** ${groupSize} чел.`
  );

  const summaryBudgetCurrency = tripBudgetCurrency(trip);
  if (cs?.budgetAmount) lines.push(`**Бюджет:** ~${cs.budgetAmount} ${summaryBudgetCurrency}`);
  else if (trip.totalBudget > 0) lines.push(`**Бюджет:** ${trip.totalBudget} ${summaryBudgetCurrency}`);
  if (cs?.transport?.preferredTransport) {
    lines.push(`**Транспорт:** ${cs.transport.preferredTransport}`);
  }

  const confirmed = (trip.bookings ?? []).filter((b) => b.status === "confirmed").length;
  const pending = (trip.bookings ?? []).filter((b) => b.status === "pending").length;
  if (confirmed || pending) {
    lines.push(`**Брони:** подтверждено ${confirmed}, в работе ${pending}`);
  }

  if (stops.length) {
    lines.push("", "**Точки маршрута:**");
    for (const stop of stops) {
      lines.push(`- ${stop}`);
    }
  }

  lines.push("");
  if (stops.length || dates || trip.route?.destination) {
    lines.push("**Дальше:** уточните даты, если ещё не зафиксировали, и напишите — подберу жильё или транспорт.");
  } else {
    lines.push(
      "Пока мало деталей в карточке поездки. Откройте **Маршрут** или **Бронирование** — и я обновлю саммари."
    );
  }

  return lines.join("\n");
}
