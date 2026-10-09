/** Visit time is saved in minutes, independently of the editor display unit. */
export function visitMinutes(value: unknown, unit: "minutes" | "hours"): number | null {
  if (value == null || String(value).trim() === "") return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return null;
  const minutes = Math.round(unit === "hours" ? number * 60 : number);
  return minutes >= 1 && minutes <= 10080 ? minutes : null;
}

export function formatVisitMinutes(value: number): string {
  const hours = Math.floor(value / 60);
  const minutes = value % 60;
  if (!hours) return `${minutes} ${minutes === 1 ? "минута" : minutes >= 2 && minutes <= 4 ? "минуты" : "минут"}`;
  const hourText = `${hours} ${hours === 1 || hours % 10 === 1 && hours % 100 !== 11 ? "час" : hours % 10 >= 2 && hours % 10 <= 4 && (hours % 100 < 12 || hours % 100 > 14) ? "часа" : "часов"}`;
  if (!minutes) return hourText;
  return `${hourText} ${minutes} ${minutes === 1 ? "минута" : minutes >= 2 && minutes <= 4 ? "минуты" : "минут"}`;
}

export function formatVisitDuration(start: number | null, end: number | null): string {
  if (start == null && end == null) return "";
  if (start == null) return `До ${formatVisitMinutes(end!)}`;
  if (end == null || end === start) return formatVisitMinutes(start);
  return `${formatVisitMinutes(start)} – ${formatVisitMinutes(end)}`;
}
