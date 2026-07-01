"use client";

import { useEffect, useState, Suspense, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslation } from "react-i18next";
import { CheckCircle, AlertCircle, MailCheck } from "lucide-react";
import { Button, Input, Loader } from "./ui";
import { AuthExperienceShell, authPageStyles } from "@/components/auth/AuthPageShell";
import formStyles from "@/components/auth/AuthFormShared.module.scss";
import { postAuthPath, safePostAuthRedirect } from "@/lib/postAuthRedirect";
import { useAuthStore } from "@/store/authStore";
import { getAccessToken } from "@/lib/apiClient";

type State = "idle" | "loading" | "success" | "error";

function authHeaders(): HeadersInit {
  const token = getAccessToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function VerifyEmailInner() {
  const { t } = useTranslation();
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const queryEmail = searchParams.get("email") ?? "";
  const redirect = safePostAuthRedirect(searchParams.get("redirect"));
  const { loginWithOAuth, user } = useAuthStore();

  const [state, setState] = useState<State>(token ? "loading" : "idle");
  const [email, setEmail] = useState(queryEmail || user?.email || "");
  const [code, setCode] = useState("");
  const [nextPath, setNextPath] = useState("/dashboard/trips");
  const [errorMsg, setErrorMsg] = useState("");
  const [resendMsg, setResendMsg] = useState("");
  const [resending, setResending] = useState(false);

  useEffect(() => {
    if (!queryEmail && user?.email) setEmail(user.email);
  }, [queryEmail, user?.email]);

  useEffect(() => {
    if (!token) return;

    setState("loading");
    fetch(`/api/auth/verify-email?token=${encodeURIComponent(token)}`, {
      headers: authHeaders(),
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error ?? t("auth.verifyError"));
        loginWithOAuth(data);
        setNextPath(postAuthPath(data.user, redirect));
        setState("success");
      })
      .catch((err) => {
        setErrorMsg(err instanceof Error ? err.message : t("auth.verifyError"));
        setState("error");
      });
  }, [token, loginWithOAuth, redirect, t]);

  const handleVerifyCode = async (event: FormEvent) => {
    event.preventDefault();
    if (code.length !== 6 || state === "loading") return;

    setState("loading");
    setErrorMsg("");
    setResendMsg("");
    try {
      const res = await fetch("/api/auth/verify-email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders(),
        },
        body: JSON.stringify({ email: email || undefined, code }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? t("auth.verifyError"));
      loginWithOAuth(data);
      setNextPath(postAuthPath(data.user, redirect));
      setState("success");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t("auth.verifyError"));
      setState("error");
    }
  };

  const handleResend = async () => {
    setResending(true);
    setErrorMsg("");
    setResendMsg("");
    try {
      const res = await fetch("/api/auth/resend-verification", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders(),
        },
        body: JSON.stringify({ email: email || undefined }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? t("auth.verifyError"));
      setResendMsg(t("auth.verifyCodeSent", "Новый код отправлен"));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t("auth.verifyError"));
      setState("error");
    } finally {
      setResending(false);
    }
  };

  return (
    <AuthExperienceShell>
      {state === "loading" && token && (
        <div className={authPageStyles.centered}>
          <Loader size="lg" className={authPageStyles.icon} />
          <h1 className={authPageStyles.heading}>{t("auth.verifyLoading")}</h1>
        </div>
      )}

      {state === "success" && (
        <div className={authPageStyles.centered}>
          <CheckCircle size={48} className={authPageStyles.icon} />
          <h1 className={authPageStyles.heading}>{t("auth.verifySuccessTitle")}</h1>
          <p className={authPageStyles.sub}>{t("auth.verifySuccessSub")}</p>
          <Button type="button" variant="primary" size="md" block onClick={() => router.replace(nextPath)}>
            {t("auth.verifyGoToApp")}
          </Button>
        </div>
      )}

      {state !== "success" && !token && (
        <form className={authPageStyles.centered} onSubmit={handleVerifyCode}>
          <MailCheck size={48} className={authPageStyles.icon} />
          <h1 className={authPageStyles.heading}>
            {t("auth.verifyCodeTitle", "Введите код из письма")}
          </h1>
          <p className={authPageStyles.sub}>
            {t("auth.verifyCodeSub", "Мы отправили 6-значный код на вашу электронную почту.")}
          </p>

          <div style={{ width: "100%", display: "grid", gap: 14 }}>
            <Input
              label={t("auth.email")}
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              fieldSize="lg"
              autoComplete="email"
            />
            <Input
              label={t("auth.verifyCodeLabel", "Код подтверждения")}
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="000000"
              fieldSize="lg"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
            />
          </div>

          {state === "error" && errorMsg && <p className={formStyles.noticeError}>{errorMsg}</p>}
          {resendMsg && <p className={formStyles.noticeSuccess}>{resendMsg}</p>}

          <Button type="submit" variant="primary" size="md" block disabled={state === "loading" || code.length !== 6}>
            {state === "loading" ? t("common.loading", "Загрузка…") : t("auth.verifyCodeSubmit", "Подтвердить email")}
          </Button>
          <Button type="button" variant="ghost" size="md" block disabled={resending} onClick={handleResend}>
            {resending ? t("common.loading", "Загрузка…") : t("auth.verifyCodeResend", "Отправить код ещё раз")}
          </Button>
        </form>
      )}

      {state === "error" && token && (
        <div className={authPageStyles.centered}>
          <AlertCircle size={48} style={{ color: "var(--c-danger)" }} />
          <h1 className={authPageStyles.heading}>{t("auth.verifyInvalidTitle")}</h1>
          <p className={authPageStyles.sub}>{errorMsg}</p>
          <Button type="button" variant="outline" size="md" block onClick={() => router.push("/verify-email")}>
            {t("auth.verifyCodeSubmit", "Ввести код")}
          </Button>
        </div>
      )}
    </AuthExperienceShell>
  );
}

export function VerifyEmailClient() {
  return (
    <Suspense fallback={null}>
      <VerifyEmailInner />
    </Suspense>
  );
}
