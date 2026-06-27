"use client";

import { useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CheckCircle, AlertCircle, Loader } from "lucide-react";
import { Button } from "./ui/Button";
import { useAuthStore } from "@/store/authStore";
import styles from "./AuthScreen.module.scss";

type State = "loading" | "success" | "error";

export function VerifyEmailClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const { loginWithOAuth } = useAuthStore();

  const [state, setState] = useState<State>("loading");
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (!token) { setState("error"); setErrorMsg("Токен не найден"); return; }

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
    <div className={styles.screen}>
      <section className={styles.formSide}>
        <div className={styles.topRow}>
          <div className={styles.brand}><span className={styles.mark}>V</span>Vandrouka</div>
        </div>

        <div className={styles.formCenter}>
          {state === "loading" && (
            <div className={styles.resetSuccess}>
              <Loader size={48} className={styles.resetIcon} />
              <h1 className={styles.heading}>Подтверждаем email…</h1>
            </div>
          )}

          {state === "success" && (
            <div className={styles.resetSuccess}>
              <CheckCircle size={48} className={styles.resetIcon} />
              <h1 className={styles.heading}>Email подтверждён!</h1>
              <p className={styles.sub}>Теперь ваш аккаунт полностью активирован.</p>
              <Button
                type="button"
                variant="primary"
                size="md"
                block
                onClick={() => router.push("/dashboard/chat")}
              >
                Перейти в приложение
              </Button>
            </div>
          )}

          {state === "error" && (
            <div className={styles.resetSuccess}>
              <AlertCircle size={48} style={{ color: "var(--c-danger)" }} />
              <h1 className={styles.heading}>Ссылка недействительна</h1>
              <p className={styles.sub}>{errorMsg}</p>
              <Button
                type="button"
                variant="outline"
                size="md"
                block
                onClick={() => router.push("/dashboard/chat")}
              >
                В приложение
              </Button>
            </div>
          )}
        </div>

        <footer className={styles.bottom}>
          © {new Date().getFullYear()} Vandrouka · TIC Belarus
        </footer>
      </section>

      <section className={styles.visualSide} aria-hidden>
        <div className={styles.visualInner}>
          <header className={styles.visualHeader}>
            <span className={styles.visualTag}>Безопасность</span>
            <h2 className={styles.visualTitle}>Ваш аккаунт под защитой.</h2>
          </header>
        </div>
      </section>
    </div>
  );
}
