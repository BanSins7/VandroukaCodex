interface CalendarEvent {
  title: string;
  description?: string;
  location?: string;
  startDate: Date;
  durationMinutes?: number;
}

function pad(n: number) {
  return String(n).padStart(2, "0");
}

function toICSDate(d: Date): string {
  return (
    d.getUTCFullYear() +
    pad(d.getUTCMonth() + 1) +
    pad(d.getUTCDate()) +
    "T" +
    pad(d.getUTCHours()) +
    pad(d.getUTCMinutes()) +
    pad(d.getUTCSeconds()) +
    "Z"
  );
}

function escape(s: string): string {
  return s.replace(/[\\;,\n]/g, (c) => (c === "\n" ? "\\n" : `\\${c}`));
}

function buildICS(events: CalendarEvent[]): string {
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Vandrouka//Travel Planner//RU",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
  ];

  for (const ev of events) {
    const end = new Date(ev.startDate.getTime() + (ev.durationMinutes ?? 60) * 60_000);
    lines.push(
      "BEGIN:VEVENT",
      `UID:vandrouka-${Date.now()}-${Math.random().toString(36).slice(2)}@vandrouka`,
      `DTSTAMP:${toICSDate(new Date())}`,
      `DTSTART:${toICSDate(ev.startDate)}`,
      `DTEND:${toICSDate(end)}`,
      `SUMMARY:${escape(ev.title)}`,
    );
    if (ev.description) lines.push(`DESCRIPTION:${escape(ev.description)}`);
    if (ev.location) lines.push(`LOCATION:${escape(ev.location)}`);
    lines.push("END:VEVENT");
  }

  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}

export function downloadICS(events: CalendarEvent[], filename = "vandrouka-trip.ics") {
  const ics = buildICS(events);
  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export type { CalendarEvent };
