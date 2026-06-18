"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Lock, CheckCircle, AlertCircle } from "lucide-react";
import { Button } from "./ui/Button";
import { Input } from "./ui/Input";
import { ThemeToggle } from "./ui/ThemeSwitcher";
import { api, ApiError } from "@/lib/apiClient";
import { showToast } from "@/lib/toast";
import styles from "./AuthScreen.module.scss";

export function ResetPasswordClient() {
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
    if (password.length < 8) next.password = "Минимум 8 символов";
    else if (!/[A-ZА-ЯЁ]/.test(password)) next.password = "Добавьте заглавную букву";
    else if (!/[0-9]/.test(password)) next.password = "Добавьте цифру";
    if (password !== confirm) next.confirm = "Пароли не совпадают";
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setIsLoading(true);
    try {
      await api.post("/auth/reset-password", { token, password }, { skipAuth: true });
      setDone(true);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Ошибка при сохранении пароля";
      showToast.error(msg);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className={styles.screen}>
      <section className={styles.formSide}>
        <div className={styles.topRow}>
          <div className={styles.brand}><span className={styles.mark}>V</span>Vandrouka</div>
          <ThemeToggle />
        </div>

        <div className={styles.formCenter}>
          {!tokenValid && (
            <div className={styles.resetSuccess}>
              <AlertCircle size={48} style={{ color: "var(--c-danger)" }} />
              <h1 className={styles.heading}>Ссылка недействительна</h1>
              <p className={styles.sub}>
                Ссылка для сброса пароля устарела или уже была использована.
                Запросите новую.
              </p>
              <Button
                type="button"
                variant="outline"
                size="md"
                block
                onClick={() => router.push("/auth")}
              >
                Вернуться ко входу
              </Button>
            </div>
          )}

          {tokenValid === true && !done && (
            <>
              <h1 className={styles.heading}>Новый пароль</h1>
              <p className={styles.sub}>Придумайте надёжный пароль для вашего аккаунта.</p>
              <form className={styles.form} onSubmit={handleSubmit} noValidate>
                <Input
                  label="Новый пароль"
                  name="password"
                  type="password"
                  iconLeft={<Lock size={14} />}
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  error={errors.password}
                  hint="Минимум 8 символов, заглавная буква и цифра"
                  autoComplete="new-password"
                />
                <Input
                  label="Повторите пароль"
                  name="confirm"
                  type="password"
                  iconLeft={<Lock size={14} />}
                  placeholder="••••••••"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  error={errors.confirm}
                  autoComplete="new-password"
                />
                <Button type="submit" variant="primary" size="lg" block>
                  Сохранить пароль
                </Button>
              </form>
            </>
          )}

          {done && (
            <div className={styles.resetSuccess}>
              <CheckCircle size={48} className={styles.resetIcon} />
              <h1 className={styles.heading}>Пароль изменён</h1>
              <p className={styles.sub}>Теперь вы можете войти с новым паролем.</p>
              <Button
                type="button"
                variant="primary"
                size="md"
                block
                onClick={() => router.push("/auth")}
              >
                Войти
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
            <h2 className={styles.visualTitle}>Защитите свой аккаунт надёжным паролем.</h2>
            <p className={styles.visualSub}>
              Используйте уникальный пароль, который вы не используете на других сайтах.
            </p>
          </header>
        </div>
      </section>
    </div>
  );
}
