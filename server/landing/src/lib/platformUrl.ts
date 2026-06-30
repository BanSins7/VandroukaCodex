/** Main Vandrouka app (Next.js) — separate from marketing landing routes. */
export const platformUrl = (import.meta.env.VITE_PLATFORM_URL ?? "http://localhost:3000").replace(/\/$/, "");

export function platformAuthUrl(): string {
  return `${platformUrl}/auth`;
}
