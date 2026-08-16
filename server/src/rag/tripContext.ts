import { query } from "../db.js";
import { geocodeReverse } from "../lib/geocoder.js";

export interface AlesyaCurrentLocation {
  lat: number;
  lng: number;
}

export interface AlesyaTripContextSnapshot {
  context: string;
  currentCity: string | null;
}

function cityFromAddress(address?: Record<string, string>): string | null {
  if (!address) return null;
  return address.city ?? address.town ?? address.village ?? address.municipality ?? address.hamlet ?? null;
}

async function resolveCurrentCity(location?: AlesyaCurrentLocation): Promise<string | null> {
  if (!location || !Number.isFinite(location.lat) || !Number.isFinite(location.lng)) return null;
  const reversed = await geocodeReverse(location.lat, location.lng);
  if (!reversed.ok || !reversed.hit) return null;
  return cityFromAddress(reversed.hit.address);
}

export async function fetchTripContext(
  tripId: string,
  options: { currentLocation?: AlesyaCurrentLocation } = {}
): Promise<string | null> {
  const trip = await query<{
    name: string;
    description: string;
    note: string;
    start_date: string | null;
    end_date: string | null;
    route_json: unknown;
    creation_state_json: Record<string, unknown> | null;
  }>(
    `SELECT name, description, note,
            start_date::text, end_date::text, route_json,
            creation_state_json
     FROM trips WHERE id = $1`,
    [tripId]
  );

  if (!trip[0]) return null;

  const t = trip[0];
  const cs = t.creation_state_json || {};
  const parts: string[] = [`Поездка «${t.name}»`];
  const currentCity = await resolveCurrentCity(options.currentLocation);
  parts.push(`Текущий город пользователя: ${currentCity ?? "не определён"}`);

  if (t.description) parts.push(`Описание: ${t.description}`);
  if (t.note) parts.push(`Заметка организатора: ${t.note}`);
  if (t.start_date) {
    parts.push(`Даты: ${t.start_date}${t.end_date ? ` — ${t.end_date}` : ""}`);
  }

  // departure from creation_state_json
  const departure = cs.departureLocation as Record<string, unknown> | undefined;
  if (departure?.label) {
    const lat = departure.lat;
    const lng = departure.lng;
    const coords = lat != null && lng != null ? ` (${lat}, ${lng})` : "";
    parts.push(`Отправление: ${departure.label}${coords}`);
  } else if (departure?.city) {
    parts.push(`Отправление: ${departure.city}`);
  }

  // travel dates from creation_state_json
  const travelDates = cs.travelDates as Record<string, unknown> | undefined;
  if (travelDates?.departureDate && (!t.start_date || !t.end_date)) {
    const dep = travelDates.departureDate;
    const ret = travelDates.returnDate;
    const flex = travelDates.flexibleDates ? " (гибкие)" : "";
    parts.push(`Даты (визард): ${dep}${ret ? ` — ${ret}` : ""}${flex}`);
  }

  // trip goal
  const goal = cs.selectedTripGoal as string | undefined;
  const customGoal = cs.customTripGoal as string | undefined;
  if (goal || customGoal) {
    const goalParts: string[] = [];
    if (goal) goalParts.push(goal);
    if (customGoal) goalParts.push(customGoal);
    parts.push(`Цель поездки: ${goalParts.join(": ")}`);
  }

  // transport
  const transport = cs.transport as Record<string, unknown> | undefined;
  if (transport?.preferredTransport) {
    parts.push(`Предпочитаемый транспорт: ${transport.preferredTransport}`);
  }

  // budget
  const budgetAmount = cs.budgetAmount as number | undefined;
  const budgetCurrency = cs.budgetCurrency as string | undefined;
  if (budgetAmount !== undefined && budgetAmount !== null) {
    parts.push(`Плановый бюджет: ${budgetAmount} ${budgetCurrency || "BYN"}`);
  }

  const route = t.route_json as { destination?: string; points?: Array<{ name?: string; description?: string }> } | null;
  if (route?.destination) parts.push(`Направление маршрута: ${route.destination}`);
  if (route?.points?.length) {
    const stops = route.points
      .slice(0, 10)
      .map((p) => (p.description ? `${p.name}: ${p.description}` : p.name))
      .filter(Boolean)
      .join("; ");
    if (stops) parts.push(`Точки маршрута: ${stops}`);
  }

  // route_stops (day-by-day plan). Keep provenance explicit so the model does
  // not infer a city or known POI from the title of a user-created stop.
  const stops = await query<{
    id: string;
    name: string;
    description: string;
    day: number;
    time: string | null;
    stop_type: string;
    place_id: string | null;
    lat: string | null;
    lng: string | null;
    catalog_city: string | null;
    catalog_address: string | null;
  }>(
    `SELECT rs.id, rs.name, rs.description, rs.day, rs.time, rs.stop_type, rs.place_id,
            rs.lat::text, rs.lng::text, lc.city AS catalog_city, lc.address AS catalog_address
     FROM route_stops rs
     LEFT JOIN location_catalog lc ON lc.id = rs.place_id
     WHERE rs.trip_id = $1
     ORDER BY rs.day, rs.position
     LIMIT 30`,
    [tripId]
  );
  if (stops.length) {
    parts.push(
      `Остановки (по дням): ${stops.map((stop) => {
        const time = stop.time ? ` ${String(stop.time).slice(0, 5)}` : "";
        const details: string[] = [];
        if (stop.place_id) {
          details.push("подтверждённая точка поездки");
          if (stop.catalog_city) details.push(`город: ${stop.catalog_city}`);
          if (stop.catalog_address) details.push(`адрес: ${stop.catalog_address}`);
        } else {
          details.push("пользовательская точка; не выводить город/тип объекта только из названия");
        }
        if (stop.lat && stop.lng) details.push(`координаты: ${stop.lat}, ${stop.lng}`);
        if (stop.stop_type) details.push(`тип маршрута: ${stop.stop_type}`);
        return `День ${stop.day}${time} — ${stop.name}${stop.description ? ` (${stop.description})` : ""} [${details.join("; ")}]`;
      }).join("; ")}`
    );
  }

  const stopByCalendarEventId = new Map<string, (typeof stops)[number]>(
    stops.map((stop) => [`cal-stop-${tripId}-${stop.id}`, stop])
  );

  // calendar_events: the actual activity schedule required by the Alesya product contract.
  const calendarEvents = await query<{
    id: string;
    date: string;
    start_time: string | null;
    title: string;
    tag: string | null;
    type: string;
  }>(
    `SELECT id, date::text, start_time::text, title, tag, type
     FROM calendar_events
     WHERE trip_id = $1
     ORDER BY date, start_time NULLS LAST, position
     LIMIT 80`,
    [tripId]
  );
  if (calendarEvents.length) {
    parts.push(
      `Расписание активностей: ${calendarEvents.map((event) => {
        const time = event.start_time ? String(event.start_time).slice(0, 5) : "время не указано";
        const tag = event.tag ? `, ${event.tag}` : "";
        const linkedStop = stopByCalendarEventId.get(event.id);
        const grounding = linkedStop
          ? linkedStop.place_id
            ? `связано с подтверждённой точкой${linkedStop.catalog_city ? `; город: ${linkedStop.catalog_city}` : ""}`
            : "связано с пользовательской точкой; географию не выводить только из названия"
          : "пользовательское/служебное событие; география не подтверждена названием";
        return `${event.date} ${time} — ${event.title}${tag} [${grounding}]`;
      }).join("; ")}`
    );
  } else {
    parts.push("Расписание активностей: пока пусто");
  }

  // route_legs (transport between stops)
  const legs = await query<{ from_stop: string; to_stop: string; mode: string; duration: string; distance: string }>(
    `SELECT rs1.name AS from_stop, rs2.name AS to_stop, rl.mode, rl.duration, rl.distance
     FROM route_legs rl
     JOIN route_stops rs1 ON rs1.id = rl.from_stop_id
     JOIN route_stops rs2 ON rs2.id = rl.to_stop_id
     WHERE rl.trip_id = $1
     ORDER BY rl.position
     LIMIT 15`,
    [tripId]
  );
  if (legs.length) {
    parts.push(
      `Переезды: ${legs.map((l) => `${l.from_stop} → ${l.to_stop}: ${l.mode}, ${l.duration}, ${l.distance}`).join("; ")}`
    );
  }

  // budget categories
  const budget = await query<{ id: string; limit_amount: number; spent_amount: number }>(
    `SELECT id, COALESCE(limit_amount, 0)::float AS limit_amount, COALESCE(spent_amount, 0)::float AS spent_amount
     FROM budget_categories WHERE trip_id = $1 ORDER BY id`,
    [tripId]
  );
  if (budget.length) {
    const categoryNames: Record<string, string> = {
      transport: "Транспорт",
      accommodation: "Проживание",
      food: "Питание",
      activities: "Активности",
      insurance: "Страховка",
      souvenirs: "Сувениры",
      connectivity: "Связь",
      shopping: "Шопинг",
      other: "Прочее",
    };
    parts.push(
      `Бюджет по категориям: ${budget.map((b) => `${categoryNames[b.id] ?? b.id}: ${b.spent_amount}/${b.limit_amount} BYN`).join(", ")}`
    );
  }

  // bookings
  const bookings = await query<{ title: string; type: string; amount: number; currency: string; status: string }>(
    `SELECT title, type, COALESCE(amount, 0)::float AS amount, COALESCE(currency, 'BYN') AS currency, COALESCE(status, 'pending') AS status
     FROM trip_bookings WHERE trip_id = $1
     ORDER BY created_at DESC LIMIT 8`,
    [tripId]
  );
  if (bookings.length) {
    const statusLabels: Record<string, string> = { confirmed: "подтв.", pending: "ожид.", cancelled: "отмен." };
    parts.push(
      `Бронирования: ${bookings.map((b) => `${b.title} (${b.type}, ${b.amount} ${b.currency}, ${statusLabels[b.status] ?? b.status})`).join("; ")}`
    );
  }

  // members with preferences
  const members = await query<{ name: string; role: string; preferences: unknown }>(
    `SELECT COALESCE(u.name, '') AS name,
            COALESCE(m.role, 'member') AS role,
            m.preferences_json AS preferences
     FROM trip_members m
     LEFT JOIN users u ON u.id = m.user_id
     WHERE m.trip_id = $1
     LIMIT 20`,
    [tripId]
  );
  if (members.length) {
    const memberLines = members.map((m) => {
      const prefs = m.preferences as Record<string, unknown> | null;
      const extras: string[] = [];
      if (prefs?.dietaryRestrictions) extras.push(`диета: ${prefs.dietaryRestrictions}`);
      if (prefs?.activityLevel) extras.push(`активность: ${prefs.activityLevel}`);
      if (prefs?.bringing) extras.push(`везёт: ${prefs.bringing}`);
      return extras.length
        ? `${m.name} (${m.role} — ${extras.join(", ")})`
        : `${m.name} (${m.role})`;
    });
    parts.push(`Участники (${members.length}): ${memberLines.join("; ")}`);
  }

  // selected locations
  const selections = await query<{ name: string; description: string }>(
    `SELECT name, description FROM trip_location_selections WHERE trip_id = $1 LIMIT 10`,
    [tripId]
  );
  if (selections.length) {
    parts.push(
      `Выбранные места: ${selections.map((s) => `${s.name}${s.description ? ` — ${s.description}` : ""}`).join("; ")}`
    );
  }

  return parts.join("\n");
}


export async function fetchTripContextSnapshot(
  tripId: string,
  options: { currentLocation?: AlesyaCurrentLocation } = {}
): Promise<AlesyaTripContextSnapshot | null> {
  const context = await fetchTripContext(tripId, options);
  if (!context) return null;
  const currentCityLine = context.split("\n").find((line) => line.startsWith("Текущий город пользователя:"));
  const raw = currentCityLine?.slice("Текущий город пользователя:".length).trim() ?? "";
  return {
    context,
    currentCity: raw && !raw.startsWith("не определён") ? raw : null,
  };
}
