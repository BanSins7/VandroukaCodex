import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import type { DefaultSession } from "next-auth";
import type { Provider } from "next-auth/providers";

import { getBackendApiUrl } from "@/lib/backendUrl";

const BACKEND = getBackendApiUrl();
const googleClientId = process.env.AUTH_GOOGLE_ID?.trim();
const googleClientSecret = process.env.AUTH_GOOGLE_SECRET?.trim();
const providers: Provider[] =
  googleClientId && googleClientSecret
    ? [
        Google({
          clientId: googleClientId,
          clientSecret: googleClientSecret,
        }),
      ]
    : [];

export const { handlers, auth, signIn, signOut } = NextAuth({
  // Required when self-hosting behind a reverse proxy (nginx).
  // Auth.js v5 refuses OAuth callback hosts without this.
  trustHost: true,

  providers,

  callbacks: {
    async jwt({ token, account, profile }) {
      // First sign-in: exchange OAuth identity for Vandrouka JWT
      if (account && profile) {
        const res = await fetch(`${BACKEND}/auth/oauth`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            provider: account.provider,
            providerId: account.providerAccountId,
            email: profile.email ?? token.email,
            name: profile.name ?? token.name ?? "User",
            avatar: (profile as Record<string, unknown>).picture ?? (profile as Record<string, unknown>).image ?? null,
          }),
        });

        if (res.ok) {
          const data = await res.json();
          token.vandrouka = data as VandroukaTokenData;
        }
      }
      return token;
    },

    async session({ session, token }) {
      if (token.vandrouka) {
        (session as VandroukaSession).vandrouka = token.vandrouka as VandroukaTokenData;
      }
      return session;
    },
  },

  pages: {
    signIn: "/auth",
    error: "/auth",
  },

  session: { strategy: "jwt" },
});

interface VandroukaUser {
  id: string;
  email: string;
  name: string;
  avatar?: string;
  isVerified: boolean;
}

interface VandroukaTokenData {
  accessToken: string;
  refreshToken: string;
  user: VandroukaUser;
}

interface VandroukaSession extends DefaultSession {
  vandrouka?: VandroukaTokenData;
}

// Augment next-auth Session type
declare module "next-auth" {
  interface Session {
    vandrouka?: VandroukaTokenData;
  }
}
