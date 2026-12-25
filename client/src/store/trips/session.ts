/** Who is signed in. Read lazily: authStore imports the trips store. */
export function getIsGuest(): boolean {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { useAuthStore } = require("../authStore");
    return useAuthStore.getState().isGuest ?? false;
  } catch {
    return false;
  }
}

export function getAuthUserId(): string | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { useAuthStore } = require("../authStore");
    const { user, isGuest, isAuthenticated } = useAuthStore.getState();
    if (!isAuthenticated || isGuest) return null;
    return user?.id ?? null;
  } catch {
    return null;
  }
}
