import { query } from "../db.js";

export async function fetchTripContext(tripId: string): Promise<string | null> {
  const trip = await query<{
    name: string;
    description: string;
    note: string;
    start_date: string | null;
    end_date: string | null;
    route_json: unknown;
  }>(
    `SELECT name, description, note, start_date::text, end_date::text, route_json
     FROM trips WHERE id = $1`,
    [tripId]
  );

  if (!trip[0]) return null;

  const t = trip[0];
  const parts: string[] = [`Поездка «${t.name}»`];

  if (t.description) parts.push(`Описание: ${t.description}`);
  if (t.note) parts.push(`Заметка: ${t.note}`);
  if (t.start_date) {
    parts.push(`Даты: ${t.start_date}${t.end_date ? ` — ${t.end_date}` : ""}`);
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

  const stops = await query<{ name: string; description: string; day: number }>(
    `SELECT name, description, day FROM route_stops WHERE trip_id = $1 ORDER BY day, position LIMIT 12`,
    [tripId]
  );
  if (stops.length) {
    parts.push(
      `Остановки маршрута: ${stops.map((s) => `День ${s.day} — ${s.name}${s.description ? ` (${s.description})` : ""}`).join("; ")}`
    );
  }

  const notes = await query<{ title: string; preview: string; intro: string }>(
    `SELECT title, preview, intro FROM trip_notes WHERE trip_id = $1 ORDER BY updated_at DESC LIMIT 3`,
    [tripId]
  );
  for (const note of notes) {
    parts.push(`Заметка «${note.title}»: ${note.preview || note.intro}`.slice(0, 400));
  }

  const selections = await query<{ name: string; description: string }>(
    `SELECT name, description FROM trip_location_selections WHERE trip_id = $1 LIMIT 8`,
    [tripId]
  );
  if (selections.length) {
    parts.push(
      `Выбранные места: ${selections.map((s) => `${s.name}${s.description ? ` — ${s.description}` : ""}`).join("; ")}`
    );
  }

  return parts.join("\n");
}
