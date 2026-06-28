import type { TripMember } from "@/store/tripsStore";

export type MemberStatus = NonNullable<TripMember["status"]>;

export const STATUS_OPTIONS: MemberStatus[] = ["ready", "adding_stops", "pending_bookings", "planning"];

export function readinessScore(status: TripMember["status"] | undefined): number {
  switch (status) {
    case "ready":
      return 100;
    case "adding_stops":
      return 65;
    case "pending_bookings":
      return 35;
    case "planning":
      return 50;
    default:
      return 40;
  }
}

export function statusTone(status: TripMember["status"] | undefined): "success" | "warning" | "brand" | "neutral" {
  switch (status) {
    case "ready":
      return "success";
    case "pending_bookings":
      return "warning";
    case "adding_stops":
      return "brand";
    default:
      return "neutral";
  }
}

export function memberStatusLabel(
  status: TripMember["status"] | undefined,
  t: (key: string, fallback: string) => string
): string {
  switch (status) {
    case "ready":
      return t("tripWorkspace.participants.ready", "Готов");
    case "adding_stops":
      return t("tripWorkspace.participants.addingStops", "Добавляет места");
    case "pending_bookings":
      return t("tripWorkspace.participants.pendingBookings", "Ждёт брони");
    case "planning":
      return t("tripWorkspace.participants.planning", "Планирует");
    default:
      return t("tripWorkspace.participants.active", "Активен");
  }
}
