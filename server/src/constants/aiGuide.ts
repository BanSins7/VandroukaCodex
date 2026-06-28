/** Stable internal user id for Alesya — must exist in `users` (UUID for prod FK). */
export const AI_GUIDE_USER_ID =
  process.env.INTERNAL_AI_USER_ID ?? "a1e50000-0000-4000-8000-000000000001";

export const AI_GUIDE_USER_NAME = process.env.INTERNAL_AI_USER_NAME ?? "Алеся";

export const AI_GUIDE_USER_EMAIL = "alesya@internal.vandrouka";
