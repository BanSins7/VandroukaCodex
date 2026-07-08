"use client";

import { ArrowRight, Lock, Mail, RotateCcw, ShieldCheck, UserRound, X } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { signIn } from "next-auth/react";
import { AuthExperienceShell } from "@/components/auth/AuthPageShell";
import formStyles from "@/components/auth/AuthFormShared.module.scss";
import { authPageStyles } from "@/components/auth/AuthPageShell";
import { Button, Input, SegmentedControl } from "@/components/ui";
import { ApiError } from "@/lib/apiClient";
import { postAuthPath, safePostAuthRedirect } from "@/lib/postAuthRedirect";
import { forgetRecentAccount, readRecentAccounts, useAuthStore, type RecentAccount } from "@/store/authStore";
import { useProfileStore } from "@/store/profileStore";

type LoginMode = "password" | "magic";
type View = "login" | "forgot" | "forgot-sent";
type Status = "idle" | "sending" | "sent" | "error";

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

export function SimpleLoginScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const searchParams = useSearchParams();
  const login = useAuthStore((s) => s.login);
  const loginWithOAuth = useAuthStore((s) => s.loginWithOAuth);
  const sendPasswordReset = useAuthStore((s) => s.sendPasswordReset);
  const isLoading = useAuthStore((s) => s.isLoading);

  const [view, setView] = useState<View>("login");
  const [loginMode, setLoginMode] = useState<LoginMode>("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [emailCode, setEmailCode] = useState("");
  const [pendingEmail, setPendingEmail] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [status, setStatus] = useState<Status>("idle");
  const [message, setMessage] = useState("");
  const [recentAccounts, setRecentAccounts] = useState(readRecentAccounts);
  const [signInAccountId, setSignInAccountId] = useState<string | null>(null);

  const oauthError = searchParams.get("error") === "oauth";
  const redirect = safePostAuthRedirect(searchParams.get("redirect"));
  const registerHref = redirect ? `/register?redirect=${encodeURIComponent(redirect)}` : "/register";

  function isValidEmail(value: string) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
  }

  async function afterAuth() {
    await useProfileStore.getState().loadRemoteProfile();
    await useAuthStore.getState().refreshUser();
    const path = postAuthPath(useAuthStore.getState().user, redirect);
    router.replace(path);
  }

  async function selectRecentAccount(account: RecentAccount) {
    setEmail(account.email);
    setLoginMode("password");
    setStatus("sending");
    setMessage("");
    setSignInAccountId(account.id);
    try {
      // Полноценный вход без пароля: пробуем восстановить сессию
      // через httpOnly refresh-cookie, сохранённую сервером при прошлых входах.
      const res = await fetch("/api/auth/session", { credentials: "include" });
      const data = await res.json().catch(() => ({}));
      const user = data.user as { id?: string; email?: string } | undefined;
      const matches = user && (user.id === account.id || (user.email ?? "").toLowerCase() === account.email.toLowerCase());
      if (matches && data.accessToken && data.refreshToken && data.user) {
        loginWithOAuth({
          accessToken: data.accessToken,
          refreshToken: data.refreshToken,
          user: data.user,
        });
        await afterAuth();
        return;
      }
    } catch {
      // refresh failed — fallback to password entry below
    }
    // Нет действительной сессии — просим пользователя ввести пароль.
    setStatus("idle");
    setMessage("");
    setSignInAccountId(null);
  }

  async function handlePasswordSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isValidEmail(email)) {
      setStatus("error");
      setMessage(t("auth.validEmail"));
      return;
    }
    if (!password) {
      setStatus("error");
      setMessage(t("auth.minChars", { n: 1 }));
      return;
    }

    setStatus("sending");
    setMessage("");
    try {
      await login(email.trim(), password);
      await afterAuth();
    } catch (err) {
      if (err instanceof ApiError && err.body?.verificationRequired) {
        // Пользователь уже входил ранее — в браузере сохранён refresh-токен (httpOnly cookie).
        // Вместо ручного ввода кода пробуем восстановить сессию через серверный refresh.
        try {
          const res = await fetch("/api/auth/session", { credentials: "include" });
          const data = await res.json().catch(() => ({}));
          if (data.accessToken && data.refreshToken && data.user) {
            loginWithOAuth({
              accessToken: data.accessToken,
              refreshToken: data.refreshToken,
              user: data.user,
            });
            await afterAuth();
            return;
          }
        } catch {
          // refresh failed — fall through to code entry below
        }
        const nextEmail = String(err.body.email ?? email.trim()).trim().toLowerCase();
        setPendingEmail(nextEmail);
        setEmail(nextEmail);
        setEmailCode("");
        setCodeSent(true);
        setLoginMode("magic");
        setStatus("sent");
        setMessage(err.message || t("auth.verifyCodeSent"));
        return;
      }
      setStatus("error");
      setMessage(err instanceof Error ? err.message : t("auth.errorGeneric"));
    }
  }

  async function requestEmailCode(targetEmail: string) {
    const normalizedEmail = targetEmail.trim().toLowerCase();
    if (!isValidEmail(normalizedEmail)) {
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
        body: JSON.stringify({ email: normalizedEmail }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? t("auth.errorSending"));

      if (data.accessToken && data.refreshToken && data.user) {
        loginWithOAuth({
          accessToken: data.accessToken,
          refreshToken: data.refreshToken,
          user: data.user,
        });
        await afterAuth();
        return;
      }

      setPendingEmail(String(data.email ?? normalizedEmail));
      setEmail(String(data.email ?? normalizedEmail));
      setEmailCode("");
      setCodeSent(true);
      setStatus("sent");
      setMessage(data.message ?? t("auth.emailLinkSent"));
    } catch (err) {
      setStatus("error");
      setMessage(err instanceof Error ? err.message : t("auth.errorSending"));
    }
  }

  async function handleMagicSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await requestEmailCode(email);
  }

  async function handleMagicCodeSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const targetEmail = pendingEmail || email.trim();
    if (!isValidEmail(targetEmail)) {
      setStatus("error");
      setMessage(t("auth.validEmail"));
      return;
    }
    if (!/^\d{6}$/.test(emailCode)) {
      setStatus("error");
      setMessage(t("auth.verifyCodeInvalid"));
      return;
    }

    setStatus("sending");
    setMessage("");
    try {
      const res = await fetch("/api/auth/verify-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ email: targetEmail, code: emailCode }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? t("auth.verifyError"));
      loginWithOAuth(data);
      await afterAuth();
    } catch (err) {
      setStatus("error");
      setMessage(err instanceof Error ? err.message : t("auth.verifyError"));
    }
  }

  async function handleResendMagicCode() {
    await requestEmailCode(pendingEmail || email);
  }

  async function handleForgotSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isValidEmail(email)) {
      setStatus("error");
      setMessage(t("auth.validEmail"));
      return;
    }

    setStatus("sending");
    setMessage("");
    try {
      await sendPasswordReset(email.trim());
      setView("forgot-sent");
      setStatus("idle");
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

  if (view === "forgot" || view === "forgot-sent") {
    return (
      <AuthExperienceShell>
        <div>
          <h1 className={authPageStyles.heading}>
            {view === "forgot-sent" ? t("auth.forgotPasswordTitle") : t("auth.forgotPasswordTitle")}
          </h1>
          <p className={authPageStyles.sub}>
            {view === "forgot-sent"
              ? t("auth.forgotPasswordSent", { email: email.trim() })
              : t("auth.forgotPasswordSub")}
          </p>
        </div>

        {view === "forgot" && (
          <form className={formStyles.formStack} onSubmit={handleForgotSubmit}>
            <Input
              label={t("auth.email")}
              type="email"
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                if (status === "error") setStatus("idle");
              }}
              iconLeft={<Mail size={16} />}
              autoComplete="email"
              required
            />
            {status === "error" && <p className={formStyles.noticeError}>{message}</p>}
            <Button type="submit" variant="primary" size="lg" block isLoading={isLoading || status === "sending"}>
              {t("auth.sendResetLink")}
            </Button>
          </form>
        )}

        <Button
          type="button"
          variant="ghost"
          size="md"
          block
          onClick={() => {
            setView("login");
            setStatus("idle");
            setMessage("");
          }}
        >
          {t("auth.backToLogin")}
        </Button>
      </AuthExperienceShell>
    );
  }

  return (
    <AuthExperienceShell>
      <div>
        <h1 className={authPageStyles.heading}>{t("auth.loginHeading")}</h1>
        <p className={authPageStyles.sub}>{t("auth.loginSub")}</p>
      </div>

      {recentAccounts.length > 0 && (
        <section className={formStyles.recentAccounts} aria-labelledby="recent-accounts-title">
          <h2 id="recent-accounts-title" className={formStyles.recentAccountsTitle}>
            {t("auth.signInAs")}
          </h2>
          <div className={formStyles.recentAccountsList}>
            {recentAccounts.map((account) => {
              const signingIn = signInAccountId === account.id;
              return (
                <div className={formStyles.recentAccount} key={account.id}>
                  <button
                    type="button"
                    className={formStyles.recentAccountMain}
                    disabled={signingIn || isLoading}
                    onClick={() => void selectRecentAccount(account)}
                  >
                    {account.avatar ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img className={formStyles.recentAccountAvatar} src={account.avatar} alt="" />
                    ) : (
                      <span className={formStyles.recentAccountAvatarFallback}><UserRound size={18} /></span>
                    )}
                    <span className={formStyles.recentAccountIdentity}>
                      <strong>{account.name}</strong>
                      <span>{account.email}</span>
                    </span>
                    {signingIn && <span className={formStyles.recentAccountSpinner} aria-hidden />}
                  </button>
                  <button
                    type="button"
                    className={formStyles.recentAccountRemove}
                    disabled={signingIn}
                    aria-label={t("auth.forgetAccount", { name: account.name })}
                    onClick={() => {
                      forgetRecentAccount(account.id);
                      setRecentAccounts(readRecentAccounts());
                    }}
                  >
                    <X size={16} />
                  </button>
                </div>
              );
            })}
          </div>
          <p className={formStyles.recentAccountsHint}>{t("auth.signInAsHint")}</p>
        </section>
      )}

      <SegmentedControl
        fullWidth
        value={loginMode}
        onChange={(value) => {
          setLoginMode(value as LoginMode);
          setStatus("idle");
          setMessage("");
          setEmailCode("");
          setCodeSent(false);
        }}
        options={[
          { value: "password", label: t("auth.loginModePassword") },
          { value: "magic", label: t("auth.loginModeMagicLink") },
        ]}
      />

      {loginMode === "password" ? (
        <form className={formStyles.formStack} onSubmit={handlePasswordSubmit}>
          <Input
            label={t("auth.email")}
            type="email"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              if (status === "error") setStatus("idle");
            }}
            iconLeft={<Mail size={16} />}
            autoComplete="email"
            required
          />
          <Input
            label={t("auth.password")}
            type="password"
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
              if (status === "error") setStatus("idle");
            }}
            iconLeft={<Lock size={16} />}
            autoComplete="current-password"
            required
          />
          <button
            type="button"
            className={formStyles.forgotLink}
            onClick={() => {
              setView("forgot");
              setStatus("idle");
              setMessage("");
            }}
          >
            {t("auth.forgotPassword")}
          </button>
          {status === "error" && <p className={formStyles.noticeError}>{message}</p>}
          <Button
            type="submit"
            variant="primary"
            size="lg"
            block
            isLoading={isLoading || status === "sending"}
            rightIcon={<ArrowRight size={18} />}
          >
            {t("auth.signIn")}
          </Button>
        </form>
      ) : (
        <form className={formStyles.formStack} onSubmit={codeSent ? handleMagicCodeSubmit : handleMagicSubmit}>
          {!codeSent ? (
            <Input
              label={t("auth.email")}
              type="email"
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                setPendingEmail("");
                setEmailCode("");
                if (status === "error") setStatus("idle");
              }}
              iconLeft={<Mail size={16} />}
              placeholder="name@example.com"
              autoComplete="email"
              required
            />
          ) : (
            <>
              <div className={formStyles.codeIntro}>
                <ShieldCheck size={18} />
                <span>{t("auth.verifyCodeTitle")}</span>
              </div>
              <Input
                label={t("auth.email")}
                type="email"
                value={pendingEmail || email}
                onChange={(event) => {
                  setPendingEmail(event.target.value);
                  setEmail(event.target.value);
                  if (status === "error") setStatus("idle");
                }}
                iconLeft={<Mail size={16} />}
                autoComplete="email"
                required
              />
              <Input
                label={t("auth.verifyCodeLabel")}
                value={emailCode}
                onChange={(event) => {
                  setEmailCode(event.target.value.replace(/\D/g, "").slice(0, 6));
                  if (status === "error") setStatus("idle");
                }}
                iconLeft={<ShieldCheck size={16} />}
                placeholder="000000"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                required
              />
            </>
          )}
          {status === "sent" && <p className={formStyles.noticeSuccess}>{message}</p>}
          {status === "error" && <p className={formStyles.noticeError}>{message}</p>}
          <Button
            type="submit"
            variant="primary"
            size="lg"
            block
            isLoading={status === "sending"}
            rightIcon={<ArrowRight size={18} />}
          >
            {status === "sending"
              ? t("auth.signingIn")
              : codeSent
                ? t("auth.verifyCodeSubmit")
                : t("auth.continueEmail")}
          </Button>
          {codeSent && (
            <div className={formStyles.inlineActions}>
              <Button
                type="button"
                variant="ghost"
                size="md"
                leftIcon={<RotateCcw size={16} />}
                disabled={status === "sending"}
                onClick={() => void handleResendMagicCode()}
              >
                {t("auth.verifyCodeResend")}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="md"
                disabled={status === "sending"}
                onClick={() => {
                  setCodeSent(false);
                  setEmailCode("");
                  setStatus("idle");
                  setMessage("");
                }}
              >
                {t("auth.changeEmail")}
              </Button>
            </div>
          )}
        </form>
      )}

      {oauthError && <p className={formStyles.noticeError}>{t("auth.oauthError")}</p>}

      <div className={formStyles.divider}>
        <span />
        {t("auth.orDivider")}
        <span />
      </div>

      <Button type="button" variant="outline" size="lg" block leftIcon={<GoogleIcon />} onClick={() => void handleGoogleSignIn()}>
        {t("auth.continueGoogle")}
      </Button>

      <p className={formStyles.footerHint}>
        {t("auth.noAccount")}{" "}
        <Link href={registerHref}>{t("auth.register")}</Link>
      </p>
    </AuthExperienceShell>
  );
}
