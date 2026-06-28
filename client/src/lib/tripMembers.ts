import type { TripMember } from "@/store/tripsStore";

/** Onboarding mock participant ids — never real trip members. */
const PHANTOM_MEMBER_ID_PREFIXES = ["p-", "s-"];
const PHANTOM_EMAIL_DOMAIN = "@example.com";

export function isPhantomTripMember(member: { id?: string; email?: string }): boolean {
  const id = member.id ?? "";
  if (PHANTOM_MEMBER_ID_PREFIXES.some((prefix) => id.startsWith(prefix))) return true;
  const email = member.email?.trim().toLowerCase();
  if (email?.endsWith(PHANTOM_EMAIL_DOMAIN)) return true;
  return false;
}

export function sanitizeTripMembers(members: TripMember[]): TripMember[] {
  return members.filter((m) => !isPhantomTripMember(m));
}

export function isDemoInviteEmail(email: string): boolean {
  return email.trim().toLowerCase().endsWith(PHANTOM_EMAIL_DOMAIN);
}
