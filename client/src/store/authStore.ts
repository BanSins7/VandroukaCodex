import { create } from "zustand";
import { persist } from "zustand/middleware";
import { api, initTokens, clearTokens, ApiError, getRefreshToken, getAccessToken, tryRefreshTokens } from "../lib/apiClient";

export interface User {
  id: string;
  email: string;
  name: string;
  avatar?: string;
  isVerified?: boolean;
  isGuest?: boolean;
}

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  isGuest: boolean;
  isLoading: boolean;
  isHydrated: boolean; // true после восстановления токена при старте
  sessionExpiresAt: number | null;
  resetEmailSent: boolean;
  resetEmail: string | null;

  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, name: string) => Promise<void>;
  loginWithOAuth: (vandrouka: { accessToken: string; refreshToken: string; user: User }) => void;
  loginAsGuest: () => void;
  logout: () => Promise<void>;
  updateProfile: (data: Partial<Pick<User, "name">>) => Promise<void>;
  uploadAvatar: (file: File) => Promise<string>;
  sendPasswordReset: (email: string) => Promise<void>;
  clearResetState: () => void;
  checkSessionExpiry: () => void;
  refreshUser: () => Promise<void>;
  initializeAuth: () => Promise<void>; // вызывается при старте
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      isAuthenticated: false,
      isGuest: false,
      isLoading: false,
      isHydrated: false,
      sessionExpiresAt: null,
      resetEmailSent: false,
      resetEmail: null,

      login: async (email, password) => {
        set({ isLoading: true });
        try {
          const data = await api.post<{
            user: User;
            accessToken: string;
            refreshToken: string;
          }>("/auth/login", { email, password }, { skipAuth: true });

          initTokens(data.accessToken, data.refreshToken);
          set({
            user: data.user,
            isAuthenticated: true,
            isGuest: false,
            isLoading: false,
            sessionExpiresAt: Date.now() + SESSION_TTL_MS,
          });
        } catch (err) {
          set({ isLoading: false });
          throw err;
        }
      },

      register: async (email, password, name) => {
        set({ isLoading: true });
        try {
          const data = await api.post<{
            user: User;
            accessToken: string;
            refreshToken: string;
          }>("/auth/register", { email, password, name }, { skipAuth: true });

          initTokens(data.accessToken, data.refreshToken);
          set({
            user: data.user,
            isAuthenticated: true,
            isGuest: false,
            isLoading: false,
            sessionExpiresAt: Date.now() + SESSION_TTL_MS,
          });
        } catch (err) {
          set({ isLoading: false });
          throw err;
        }
      },

      loginWithOAuth: ({ accessToken, refreshToken, user }) => {
        initTokens(accessToken, refreshToken);
        set({
          user,
          isAuthenticated: true,
          isGuest: false,
          sessionExpiresAt: Date.now() + SESSION_TTL_MS,
        });
      },

      loginAsGuest: () => {
        const guestId = `guest-${Date.now()}`;
        set({
          user: {
            id: guestId,
            email: "",
            name: "Гость",
            avatar: `https://api.dicebear.com/7.x/avataaars/svg?seed=${guestId}`,
            isGuest: true,
          },
          isAuthenticated: true,
          isGuest: true,
          sessionExpiresAt: Date.now() + SESSION_TTL_MS,
        });
      },

      logout: async () => {
        const { isGuest } = get();
        if (!isGuest) {
          try { await api.post("/auth/logout"); } catch { /* ignore */ }
        }
        clearTokens();
        set({
          user: null,
          isAuthenticated: false,
          isGuest: false,
          sessionExpiresAt: null,
          resetEmailSent: false,
          resetEmail: null,
        });
      },

      updateProfile: async (data) => {
        const updated = await api.patch<User>("/auth/profile", data);
        set((state) => ({
          user: state.user ? { ...state.user, ...updated } : null,
        }));
      },

      uploadAvatar: async (file: File): Promise<string> => {
        const token = getAccessToken();
        const formData = new FormData();
        formData.append("avatar", file);

        const apiBase = typeof window !== "undefined" && window.location.hostname !== "localhost"
          ? `${window.location.origin}/api`
          : "http://localhost:4000/api";

        const res = await fetch(`${apiBase}/uploads/avatar`, {
          method: "POST",
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          body: formData,
        });

        if (res.ok) {
          const data = await res.json();
          if (data.avatar) {
            set((state) => ({
              user: state.user ? { ...state.user, avatar: data.avatar } : null,
            }));
          }
          return data.url || data.avatar;
        }
        const errData = await res.json().catch(() => ({ error: "Upload failed" }));
        throw new Error(errData.error || "Upload failed");
      },

      sendPasswordReset: async (email) => {
        set({ isLoading: true });
        try {
          await api.post("/auth/forgot-password", { email }, { skipAuth: true });
          set({ isLoading: false, resetEmailSent: true, resetEmail: email });
        } catch (err) {
          set({ isLoading: false });
          throw err;
        }
      },

      clearResetState: () => {
        set({ resetEmailSent: false, resetEmail: null });
      },

      checkSessionExpiry: () => {
        const { sessionExpiresAt, isAuthenticated } = get();
        if (isAuthenticated && sessionExpiresAt && Date.now() > sessionExpiresAt) {
          clearTokens();
          set({ user: null, isAuthenticated: false, sessionExpiresAt: null });
        }
      },

      refreshUser: async () => {
        const { isGuest } = get();
        if (isGuest) return;
        try {
          const user = await api.get<User>("/auth/me");
          set({ user });
        } catch {
          clearTokens();
          set({ user: null, isAuthenticated: false, isGuest: false, sessionExpiresAt: null });
        }
      },

      // Вызывается один раз при старте приложения.
      // Восстанавливает accessToken через refresh, не делает редирект при ошибке сети.
      initializeAuth: async () => {
        const { isAuthenticated, isGuest, sessionExpiresAt } = get();

        // Гость — сразу помечаем как hydrated
        if (isGuest) {
          set({ isHydrated: true });
          return;
        }

        // Не авторизован — просто помечаем
        if (!isAuthenticated) {
          set({ isHydrated: true });
          return;
        }

        // Сессия истекла
        if (sessionExpiresAt && Date.now() > sessionExpiresAt) {
          clearTokens();
          set({ user: null, isAuthenticated: false, isGuest: false, sessionExpiresAt: null, isHydrated: true });
          return;
        }

        // Пробуем восстановить accessToken через refresh
        const rt = typeof window !== "undefined" ? localStorage.getItem("vandrouka.refreshToken") : null;
        if (!rt) {
          // Нет refresh токена — разлогиниваем
          set({ user: null, isAuthenticated: false, isGuest: false, sessionExpiresAt: null, isHydrated: true });
          return;
        }

        try {
          const refreshed = await tryRefreshTokens();
          if (refreshed) {
            // Токен восстановлен — загружаем актуальные данные пользователя
            try {
              const user = await api.get<User>("/auth/me");
              set({ user, isHydrated: true });
            } catch {
              // Сервер недоступен, но токен есть — оставляем авторизованным с кэшированными данными
              set({ isHydrated: true });
            }
          } else {
            // Refresh не удался — разлогиниваем
            set({ user: null, isAuthenticated: false, isGuest: false, sessionExpiresAt: null, isHydrated: true });
          }
        } catch {
          // Сеть недоступна — оставляем авторизованным с кэшированными данными
          set({ isHydrated: true });
        }
      },
    }),
    {
      name: "auth-storage",
      partialize: (state) => ({
        user: state.user,
        isAuthenticated: state.isAuthenticated,
        isGuest: state.isGuest,
        sessionExpiresAt: state.sessionExpiresAt,
      }),
    }
  )
);
