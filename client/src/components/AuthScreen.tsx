"use client";

import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Mail, Lock, User as UserIcon, ArrowRight, ArrowLeft, CheckCircle } from "lucide-react";
import { signIn } from "next-auth/react";
import { Button } from "./ui/Button";
import { Input } from "./ui/Input";
import { ThemeToggle } from "./ui/ThemeSwitcher";
import { useAuthStore } from "../store/authStore";
import { showToast } from "../lib/toast";
import { cn } from "../lib/utils";
import styles from "./AuthScreen.module.scss";

type Mode = "login" | "register" | "forgot";

export function AuthScreen({ onLogin }: { onLogin: () => void }) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { login, register, isLoading, sendPasswordReset, resetEmailSent, clearResetState } = useAuthStore();

  const validateLoginRegister = () => {
    const next: Record<string, string> = {};
    if (!email.match(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)) next.email = t("auth.validEmail");

    if (mode === "register") {
      if (password.length < 8) {
        next.password = t("auth.minChars", { n: 8 });
      } else if (!/[A-Z]/.test(password) && !/[А-ЯЁ]/.test(password)) {
        next.password = t("auth.addUppercase");
      } else if (!/[0-9]/.test(password)) {
        next.password = t("auth.addDigit");
      }
    } else {
      if (password.length < 6) next.password = t("auth.minChars", { n: 6 });
    }

    if (mode === "register" && !name.trim()) next.name = t("auth.nameRequired");
    return next;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (mode === "forgot") {
      if (!email.match(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)) {
        setErrors({ email: t("auth.validEmail") });
        return;
      }
      setErrors({});
      try {
        await sendPasswordReset(email);
      } catch (err) {
        showToast.error((err as Error).message || t("auth.errorSending"));
      }
      return;
    }

    const next = validateLoginRegister();
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    try {
      if (mode === "login") {
        await login(email, password);
        showToast.success(t("auth.welcomeBack"));
      } else {
        await register(email, password, name.trim());
        showToast.success(t("auth.accountCreated"));
      }
      onLogin();
    } catch (err) {
      showToast.error((err as Error).message || t("auth.errorGeneric"));
    }
  };

  const handleSwitchMode = (next: Mode) => {
    setMode(next);
    setErrors({});
    clearResetState();
  };

  // в”Ђв”Ђ Forgot password success state в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ
  if (mode === "forgot" && resetEmailSent) {
    return (
      <div className={styles.screen}>
        <section className={styles.formSide}>
          <div className={styles.topRow}>
            <div className={styles.brand}><span className={styles.mark}>V</span>Vandrouka</div>
            <ThemeToggle />
          </div>
          <div className={styles.formCenter}>
            <div className={styles.resetSuccess}>
              <CheckCircle size={48} className={styles.resetIcon} />
              <h1 className={styles.heading}>{t("auth.checkEmail")}</h1>
              <p className={styles.sub}>
                {t("auth.checkEmailText", { email })}
              </p>
              <p className={styles.resetNote}>
                {t("auth.checkEmailNote")}
              </p>
              <Button
                type="button"
                variant="outline"
                size="md"
                block
                leftIcon={<ArrowLeft size={14} />}
                onClick={() => handleSwitchMode("login")}
              >
                {t("auth.backToLogin")}
              </Button>
            </div>
          </div>
          <footer className={styles.bottom}>В© {new Date().getFullYear()} Vandrouka В· TIC Belarus</footer>
        </section>
        <section className={styles.visualSide} aria-hidden>
          <VisualPanel />
        </section>
      </div>
    );
  }

  const actionLabel = mode === "login" ? t("auth.loginBtn") : mode === "register" ? t("auth.registerBtn") : t("auth.sendInstructions");

  return (
    <div className={styles.screen}>
      {/* в”Ђв”Ђ Left: form в”Ђв”Ђ */}
      <section className={styles.formSide}>
        <div className={styles.topRow}>
          <div className={styles.brand}><span className={styles.mark}>V</span>Vandrouka</div>
          <ThemeToggle />
        </div>

        <div className={styles.formCenter}>
          {mode === "forgot" ? (
            <>
              <button
                type="button"
                className={styles.backLink}
                onClick={() => handleSwitchMode("login")}
              >
                <ArrowLeft size={14} /> {t("common.back")}
              </button>
              <h1 className={styles.heading}>{t("auth.forgotHeading")}</h1>
              <p className={styles.sub}>{t("auth.forgotSub")}</p>
            </>
          ) : (
            <>
              <h1 className={styles.heading}>
                {mode === "login" ? t("auth.loginHeading") : t("auth.registerHeading")}
              </h1>
              <p className={styles.sub}>
                {mode === "login" ? t("auth.loginSub") : t("auth.registerSub")}
              </p>

              <div className={styles.tabs} role="tablist">
                <button
                  role="tab"
                  aria-selected={mode === "login"}
                  onClick={() => handleSwitchMode("login")}
                  className={cn(styles.tabBtn, mode === "login" && styles.active)}
                  type="button"
                >
                  {t("auth.loginTab")}
                </button>
                <button
                  role="tab"
                  aria-selected={mode === "register"}
                  onClick={() => handleSwitchMode("register")}
                  className={cn(styles.tabBtn, mode === "register" && styles.active)}
                  type="button"
                >
                  {t("auth.registerTab")}
                </button>
              </div>
            </>
          )}

          <form className={styles.form} onSubmit={handleSubmit} noValidate>
            {mode === "register" && (
              <Input
                label={t("auth.name")}
                name="name"
                iconLeft={<UserIcon size={14} />}
                placeholder={t("auth.namePlaceholder")}
                value={name}
                onChange={(e) => setName(e.target.value)}
                error={errors.name}
                autoComplete="name"
                disabled={isLoading}
              />
            )}

            <Input
              label={t("auth.email")}
              name="email"
              type="email"
              iconLeft={<Mail size={14} />}
              placeholder="you@domain.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              error={errors.email}
              autoComplete="email"
              disabled={isLoading}
            />

            {mode !== "forgot" && (
              <Input
                label={t("auth.password")}
                name="password"
                type="password"
                iconLeft={<Lock size={14} />}
                placeholder={"••••••••"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                error={errors.password}
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                hint={mode === "register" ? t("auth.passwordHint") : undefined}
                disabled={isLoading}
              />
            )}
            {mode === "register" && password.length > 0 && (
              <PasswordStrength password={password} />
            )}

            {mode === "login" && (
              <div className={styles.metaRow}>
                <label className={styles.rememberLabel}>
                  <input type="checkbox" /> {t("auth.rememberMe")}
                </label>
                <button
                  type="button"
                  className={styles.forgotLink}
                  onClick={() => handleSwitchMode("forgot")}
                >
                  {t("auth.forgotPassword")}
                </button>
              </div>
            )}

            <Button
              type="submit"
              variant="primary"
              size="lg"
              block
              isLoading={isLoading}
              className={styles.submit}
              rightIcon={mode !== "forgot" ? <ArrowRight size={14} /> : undefined}
            >
              {actionLabel}
            </Button>
          </form>

          {mode !== "forgot" && (
            <>
              <div className={styles.divider}>{t("auth.orDivider")}</div>
              <div className={styles.sso}>
                <button
                  type="button"
                  className={styles.ssoBtn}
                  onClick={() => signIn("google", { callbackUrl: "/auth/callback" })}
                >
                  {t("auth.googleSoon")}
                </button>
                {/* Apple: uncomment when AUTH_APPLE_ID is configured
                <button
                  type="button"
                  className={styles.ssoBtn}
                  onClick={() => signIn("apple", { callbackUrl: "/auth/callback" })}
                >
                  {t("auth.appleSoon")}
                </button>
                */}
              </div>

              <p className={styles.fine}>
                {t("auth.agreeText", { action: actionLabel })}{" "}
                <a href="/terms" target="_blank" rel="noopener noreferrer">{t("auth.terms")}</a>{" "}
                {t("auth.and")}{" "}
                <a href="/privacy" target="_blank" rel="noopener noreferrer">{t("auth.privacy")}</a>.
              </p>
            </>
          )}
        </div>

        <footer className={styles.bottom}>
          В© {new Date().getFullYear()} Vandrouka В· TIC Belarus
        </footer>
      </section>

      {/* в”Ђв”Ђ Right: product hint в”Ђв”Ђ */}
      <section className={styles.visualSide} aria-hidden>
        <VisualPanel />
      </section>
    </div>
  );
}

function PasswordStrength({ password }: { password: string }) {
  const { t } = useTranslation();
  const checks = [
    { label: t("auth.strengthChars"), ok: password.length >= 8 },
    { label: t("auth.strengthUpper"), ok: /[A-ZА-ЯЁ]/.test(password) },
    { label: t("auth.strengthDigit"), ok: /[0-9]/.test(password) },
  ];
  const score = checks.filter((c) => c.ok).length;
  const colors = ["var(--c-danger)", "var(--c-warning)", "var(--c-success)"];
  const labels = [t("auth.strengthWeak"), t("auth.strengthMedium"), t("auth.strengthStrong")];

  return (
    <div className={styles.passwordStrength}>
      <div className={styles.strengthBars}>
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className={styles.strengthBar}
            style={{ background: i < score ? colors[score - 1] : "var(--c-border)" }}
          />
        ))}
      </div>
      <span className={styles.strengthLabel} style={{ color: score > 0 ? colors[score - 1] : "var(--c-text-faint)" }}>
        {score > 0 ? labels[score - 1] : ""}
      </span>
    </div>
  );
}

function VisualPanel() {
  const { t } = useTranslation();
  return (
    <div className={styles.visualInner}>
      <header className={styles.visualHeader}>
        <span className={styles.visualTag}>{t("auth.alesyaActive")}</span>
        <h2 className={styles.visualTitle}>{t("auth.visualTitle")}</h2>
        <p className={styles.visualSub}>{t("auth.visualSub")}</p>
      </header>

      <div className={styles.visualMock}>
        <div className={styles.mockHeader}>
          <span className={styles.dots}><span /><span /><span /></span>
          {t("auth.mockHeader")}
        </div>
        <div className={styles.mockBody}>
          <div className={styles.mockMsg}>{t("auth.mockMsg1")}</div>
          <div className={cn(styles.mockMsg, styles.user)}>{t("auth.mockMsg2")}</div>
          <div className={styles.mockMsg}>{t("auth.mockMsg3")}</div>
          <div className={styles.mockStats}>
            <div className={styles.mockStat}>
              <div className={styles.stLabel}>{t("auth.mockPoints")}</div>
              <div className={styles.stValue}>3</div>
            </div>
            <div className={styles.mockStat}>
              <div className={styles.stLabel}>{t("auth.mockDistance")}</div>
              <div className={styles.stValue}>208 км</div>
            </div>
            <div className={styles.mockStat}>
              <div className={styles.stLabel}>{t("auth.mockBudget")}</div>
              <div className={styles.stValue}>~240 BYN</div>
            </div>
          </div>
        </div>
      </div>

      <footer className={styles.visualFooter}>{t("auth.trustedBy")}</footer>
    </div>
  );
}