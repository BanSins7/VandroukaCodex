"use client";

import { useState, useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslation } from "react-i18next";
import { CheckCircle, AlertCircle } from "lucide-react";
import { Button, Loader } from "./ui";
import { AuthExperienceShell, authPageStyles } from "@/components/auth/AuthPageShell";
import { useAuthStore } from "@/store/authStore";

type State = "loading" | "success" | "error";

function VerifyEmailInner() {
  const { t } = useTranslation();
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const { loginWithOAuth } = useAuthStore();

  const [state, setState] = useState<State>("loading");
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (!token) {
      setState("error");
      setErrorMsg(t("auth.verifyTokenMissing"));
      return;
    }

    fetch(`/api/auth/verify-email?token=${encodeURIComponent(token)}`)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error ?? t("auth.verifyError"));
        loginWithOAuth(data);
        setState("success");
      })
      .catch((err) => {
        setErrorMsg(err instanceof Error ? err.message : t("auth.verifyError"));
        setState("error");
      });
  }, [token, loginWithOAuth, t]);

  return (
    <AuthExperienceShell>
      {state === "loading" && (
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
          <Button type="button" variant="primary" size="md" block onClick={() => router.push("/dashboard/trips")}>
            {t("auth.verifyGoToApp")}
          </Button>
        </div>
      )}

      {state === "error" && (
        <div className={authPageStyles.centered}>
          <AlertCircle size={48} style={{ color: "var(--c-danger)" }} />
          <h1 className={authPageStyles.heading}>{t("auth.verifyInvalidTitle")}</h1>
          <p className={authPageStyles.sub}>{errorMsg}</p>
          <Button type="button" variant="outline" size="md" block onClick={() => router.push("/auth")}>
            {t("auth.signIn")}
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
