"use client";

import { useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslation } from "react-i18next";
import { Lock, CheckCircle, AlertCircle } from "lucide-react";
import { Button, Input } from "./ui";
import { AuthExperienceShell, authPageStyles } from "@/components/auth/AuthPageShell";
import { api, ApiError } from "@/lib/apiClient";
import { showToast } from "@/lib/toast";

function ResetPasswordInner() {
  const { t } = useTranslation();
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const tokenValid = !!token;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (password.length < 8) next.password = t("auth.minChars", { n: 8 });
    else if (!/[A-ZА-ЯЁ]/.test(password)) next.password = t("auth.addUppercase");
    else if (!/[0-9]/.test(password)) next.password = t("auth.addDigit");
    if (password !== confirm) next.confirm = t("auth.passwordMismatch");
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setIsLoading(true);
    try {
      await api.post("/auth/reset-password", { token, password }, { skipAuth: true });
      setDone(true);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : t("auth.resetError");
      showToast.error(msg);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthExperienceShell>
      {!tokenValid && (
        <div className={authPageStyles.centered}>
          <AlertCircle size={48} style={{ color: "var(--c-danger)" }} />
          <h1 className={authPageStyles.heading}>{t("auth.resetInvalidTitle")}</h1>
          <p className={authPageStyles.sub}>{t("auth.resetInvalidSub")}</p>
          <Button type="button" variant="outline" size="md" block onClick={() => router.push("/auth")}>
            {t("auth.backToLogin")}
          </Button>
        </div>
      )}

      {tokenValid && !done && (
        <>
          <h1 className={authPageStyles.heading}>{t("auth.resetNewTitle")}</h1>
          <p className={authPageStyles.sub}>{t("auth.resetNewSub")}</p>
          <form onSubmit={handleSubmit} noValidate style={{ display: "grid", gap: 12 }}>
            <Input
              label={t("auth.resetNewPassword")}
              name="password"
              type="password"
              iconLeft={<Lock size={14} />}
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              error={errors.password}
              hint={t("auth.resetPasswordHint")}
              autoComplete="new-password"
            />
            <Input
              label={t("auth.resetConfirmPassword")}
              name="confirm"
              type="password"
              iconLeft={<Lock size={14} />}
              placeholder="••••••••"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              error={errors.confirm}
              autoComplete="new-password"
            />
            <Button type="submit" variant="primary" size="lg" block isLoading={isLoading}>
              {t("auth.resetSave")}
            </Button>
          </form>
        </>
      )}

      {done && (
        <div className={authPageStyles.centered}>
          <CheckCircle size={48} className={authPageStyles.icon} />
          <h1 className={authPageStyles.heading}>{t("auth.resetDoneTitle")}</h1>
          <p className={authPageStyles.sub}>{t("auth.resetDoneSub")}</p>
          <Button type="button" variant="primary" size="md" block onClick={() => router.push("/auth")}>
            {t("auth.signIn")}
          </Button>
        </div>
      )}
    </AuthExperienceShell>
  );
}

export function ResetPasswordClient() {
  return (
    <Suspense fallback={null}>
      <ResetPasswordInner />
    </Suspense>
  );
}
