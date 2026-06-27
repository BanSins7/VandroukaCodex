import type { User } from "@/store/authStore";

/** Legacy markers — sessions with this refresh token are migrated to real JWT on init. */
export const DEV_ACCESS_TOKEN = "dev-mock-access";
export const DEV_REFRESH_TOKEN = "dev-mock-refresh";

/** Seeded demo user (mock-group) — password set in server/src/seeds/demoMockGroup.ts */
export const DEV_LOGIN_EMAIL = "anna@example.com";
export const DEV_LOGIN_PASSWORD = "demo1234";

/** Fallback profile when backend is offline in dev. */
export const DEV_MOCK_USER: User = {
  id: "member-anna",
  email: DEV_LOGIN_EMAIL,
  name: "Anna",
  avatar: "https://api.dicebear.com/7.x/avataaars/svg?seed=Anna",
  isVerified: true,
};

export function isDevAuthEnabled(): boolean {
  return process.env.NODE_ENV === "development";
}

export function isDevAuthSession(refreshToken: string | null): boolean {
  return isDevAuthEnabled() && refreshToken === DEV_REFRESH_TOKEN;
}

export async function loginDevUserViaBackend(
  post: <T>(path: string, body: unknown, opts?: { skipAuth?: boolean }) => Promise<T>
): Promise<{ user: User; accessToken: string; refreshToken: string }> {
  return post("/auth/login", { email: DEV_LOGIN_EMAIL, password: DEV_LOGIN_PASSWORD }, { skipAuth: true });
}
