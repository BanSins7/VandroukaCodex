"use client";

import { ArrowRight, Globe2, Mail } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { signIn } from "next-auth/react";
import { ThemeToggle } from "@/components/ui";
import { postAuthPath } from "@/lib/postAuthRedirect";
import { useAuthStore } from "@/store/authStore";
import { useProfileStore } from "@/store/profileStore";
import styles from "./SimpleLoginScreen.module.scss";

type Status = "idle" | "sending" | "sent" | "error";

export function SimpleLoginScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const searchParams = useSearchParams();
  const loginWithOAuth = useAuthStore((s) => s.loginWithOAuth);
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [message, setMessage] = useState("");
  const oauthError = searchParams.get("error") === "oauth";
  const redirect = searchParams.get("redirect");

  async function handleEmailSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setStatus("error");
      setMessage(t("auth.validEmail"));
      return;
    }

    setStatus("sending");
    setMessage("");

    try {
      const res = await fetch("/api/auth/email-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? t("auth.errorSending"));

      if (data.accessToken && data.refreshToken && data.user) {
        loginWithOAuth({
          accessToken: data.accessToken,
          refreshToken: data.refreshToken,
          user: data.user,
        });
        await useProfileStore.getState().loadRemoteProfile();
        await useAuthStore.getState().refreshUser();
        const path = redirect || postAuthPath(useAuthStore.getState().user);
        router.push(path);
        return;
      }

      setStatus("sent");
      setMessage(data.message ?? t("auth.emailLinkSent"));
    } catch (err) {
      setStatus("error");
      setMessage(err instanceof Error ? err.message : t("auth.errorSending"));
    }
  }

  async function handleGoogleSignIn() {
    const callbackUrl = redirect
      ? `/auth/callback?redirect=${encodeURIComponent(redirect)}`
      : "/auth/callback";
    await signIn("google", { callbackUrl });
  }

  return (
    <main className={styles.page}>
      <header className={styles.topBar}>
        <span className={styles.brand}>Vandrouka</span>
        <ThemeToggle />
      </header>

      <section className={styles.card} aria-labelledby="login-title">
        <div className={styles.heading}>
          <h1 id="login-title">{t("auth.loginHeading")}</h1>
          <p>{t("auth.loginSub")}</p>
        </div>

        <form className={styles.form} onSubmit={handleEmailSubmit}>
          <label>
            <span>{t("auth.email")}</span>
            <div className={styles.inputShell}>
              <Mail size={20} />
              <input
                type="email"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  if (status === "error") setStatus("idle");
                }}
                placeholder="name@example.com"
                autoComplete="email"
              />
            </div>
          </label>

          <button type="submit" className={styles.primaryBtn} disabled={status === "sending"}>
            {status === "sending" ? t("auth.signingIn") : t("auth.continueEmail")}
            <ArrowRight size={20} />
          </button>
        </form>

        {status === "sent" && <p className={styles.notice}>{message}</p>}
        {status === "error" && <p className={styles.noticeError}>{message}</p>}
        {oauthError && <p className={styles.noticeError}>{t("auth.oauthError")}</p>}

        <div className={styles.divider}>
          <span />
          {t("auth.orDivider").toUpperCase()}
          <span />
        </div>

        <button type="button" className={styles.googleBtn} onClick={() => void handleGoogleSignIn()}>
          <Globe2 size={20} />
          {t("auth.continueGoogle")}
        </button>

        <p className={styles.registerHint}>
          {t("auth.noAccount")}{" "}
          <Link href="/register">{t("auth.register")}</Link>
        </p>
      </section>
    </main>
  );
}
