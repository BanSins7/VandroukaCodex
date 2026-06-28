"use client";

import { useState, useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CheckCircle, AlertCircle, Loader } from "lucide-react";
import { Button } from "./ui/Button";
import { AuthPageShell, authPageStyles } from "@/components/auth/AuthPageShell";
import { useAuthStore } from "@/store/authStore";

type State = "loading" | "success" | "error";

function VerifyEmailInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const { loginWithOAuth } = useAuthStore();

  const [state, setState] = useState<State>("loading");
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (!token) {
      setState("error");
      setErrorMsg("Токен не найден");
      return;
    }

    fetch(`/api/auth/verify-email?token=${encodeURIComponent(token)}`)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error ?? "Ошибка подтверждения");
        loginWithOAuth(data);
        setState("success");
      })
      .catch((err) => {
        setErrorMsg(err instanceof Error ? err.message : "Ошибка подтверждения");
        setState("error");
      });
  }, [token, loginWithOAuth]);

  return (
    <AuthPageShell>
      {state === "loading" && (
        <div className={authPageStyles.centered}>
          <Loader size={48} className={authPageStyles.icon} />
          <h1 className={authPageStyles.heading}>Подтверждаем email…</h1>
        </div>
      )}

      {state === "success" && (
        <div className={authPageStyles.centered}>
          <CheckCircle size={48} className={authPageStyles.icon} />
          <h1 className={authPageStyles.heading}>Email подтверждён!</h1>
          <p className={authPageStyles.sub}>Теперь ваш аккаунт полностью активирован.</p>
          <Button type="button" variant="primary" size="md" block onClick={() => router.push("/dashboard/trips")}>
            Перейти в приложение
          </Button>
        </div>
      )}

      {state === "error" && (
        <div className={authPageStyles.centered}>
          <AlertCircle size={48} style={{ color: "var(--c-danger)" }} />
          <h1 className={authPageStyles.heading}>Ссылка недействительна</h1>
          <p className={authPageStyles.sub}>{errorMsg}</p>
          <Button type="button" variant="outline" size="md" block onClick={() => router.push("/auth")}>
            Войти
          </Button>
        </div>
      )}
    </AuthPageShell>
  );
}

export function VerifyEmailClient() {
  return (
    <Suspense fallback={null}>
      <VerifyEmailInner />
    </Suspense>
  );
}
