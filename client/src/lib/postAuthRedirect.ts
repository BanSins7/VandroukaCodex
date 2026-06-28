import type { User } from "@/store/authStore";

export function needsProfileSetup(user: User | null | undefined): boolean {
  if (!user || user.isGuest) return false;
  return user.profileComplete === false;
}

export function postAuthPath(user: User | null | undefined): string {
  return needsProfileSetup(user) ? "/register" : "/dashboard/trips";
}
