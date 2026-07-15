/** Stable internal user id for Alesya — must exist in `users` (UUID for prod FK). */
const DEFAULT_AI_GUIDE_USER_ID = "a1e50000-0000-4000-8000-000000000001";
const configuredAiGuideUserId = process.env.INTERNAL_AI_USER_ID?.trim();

export const AI_GUIDE_USER_ID =
  configuredAiGuideUserId &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    configuredAiGuideUserId
  )
    ? configuredAiGuideUserId
    : DEFAULT_AI_GUIDE_USER_ID;

export const AI_GUIDE_USER_NAME = process.env.INTERNAL_AI_USER_NAME ?? "Алеся";

export const AI_GUIDE_USER_EMAIL = "alesya@internal.vandrouka";
