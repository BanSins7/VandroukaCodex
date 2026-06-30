import type { User } from "@/store/authStore";

export function needsProfileSetup(user: User | null | undefined): boolean {
  if (!user || user.isGuest) return false;
  return user.profileComplete === false;
}

export function safePostAuthRedirect(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) return null;

  try {
    const url = new URL(trimmed, "http://vandrouka.local");
    if (url.origin !== "http://vandrouka.local") return null;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return null;
  }
}

export function postAuthPath(user: User | null | undefined, redirect?: string | null): string {
  const safeRedirect = safePostAuthRedirect(redirect);
  if (needsProfileSetup(user)) {
    return safeRedirect ? `/register?redirect=${encodeURIComponent(safeRedirect)}` : "/register";
  }
  return safeRedirect ?? "/dashboard/trips";
}
