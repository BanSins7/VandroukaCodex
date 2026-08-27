import type { User } from "@/store/authStore";

/** Legacy markers — sessions with this refresh token are migrated only when dev auth is explicitly enabled. */
export const DEV_ACCESS_TOKEN = "dev-mock-access";
export const DEV_REFRESH_TOKEN = "dev-mock-refresh";

export const DEV_LOGIN_EMAIL = process.env.NEXT_PUBLIC_DEV_LOGIN_EMAIL?.trim() || "developer@localhost.invalid";
export const DEV_LOGIN_PASSWORD = process.env.NEXT_PUBLIC_DEV_LOGIN_PASSWORD ?? "";

/** Fallback profile used only by explicitly enabled local developer auth. */
export const DEV_MOCK_USER: User = {
  id: "dev-local",
  email: DEV_LOGIN_EMAIL,
  name: "Developer",
  avatar: "https://api.dicebear.com/7.x/avataaars/svg?seed=Developer",
  isVerified: true,
};

export function isDevAuthEnabled(): boolean {
  return (
    process.env.NODE_ENV === "development" &&
    process.env.NEXT_PUBLIC_ENABLE_DEV_AUTH === "true" &&
    /^\S+@\S+\.\S+$/.test(DEV_LOGIN_EMAIL) &&
    DEV_LOGIN_PASSWORD.length >= 8
  );
}

export function isDevAuthSession(refreshToken: string | null): boolean {
  return isDevAuthEnabled() && refreshToken === DEV_REFRESH_TOKEN;
}

export async function loginDevUserViaBackend(
  post: <T>(path: string, body: unknown, opts?: { skipAuth?: boolean }) => Promise<T>
): Promise<{ user: User; accessToken: string; refreshToken: string }> {
  if (!isDevAuthEnabled()) throw new Error("Developer login is disabled");
  return post("/auth/login", { email: DEV_LOGIN_EMAIL, password: DEV_LOGIN_PASSWORD }, { skipAuth: true });
}
