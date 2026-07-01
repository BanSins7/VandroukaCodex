"use client";

import { type ChangeEvent, type FormEvent, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslation } from "react-i18next";
import { Camera, CheckCircle2, RotateCcw, ShieldCheck, Sparkles } from "lucide-react";
import { AuthExperienceShell } from "@/components/auth/AuthPageShell";
import { Button, Input, Select, Textarea } from "@/components/ui";
import { api } from "@/lib/apiClient";
import { postAuthPath, safePostAuthRedirect } from "@/lib/postAuthRedirect";
import { showToast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/authStore";
import {
  type NotificationSettings,
  type PrivacySettings,
  type ProfileData,
  type TravelPreferences,
  useProfileStore,
} from "@/store/profileStore";
import Link from "next/link";
import formStyles from "@/components/auth/AuthFormShared.module.scss";
import styles from "./ProfileRegistrationFlow.module.scss";

const TOTAL_STEPS = 5;

type RemoteProfilePayload = {
  profileComplete?: boolean;
  onboardingStep?: number;
};

function browserTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

function browserLanguage() {
  if (typeof navigator === "undefined") return "English";
  const lang = navigator.language?.split("-")[0];
  const map: Record<string, string> = { ru: "Russian", be: "Belarusian", en: "English", zh: "Chinese" };
  return map[lang] ?? "English";
}

function readFileAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export function ProfileRegistrationFlow() {
  const { t } = useTranslation();
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirect = safePostAuthRedirect(searchParams.get("redirect"));
  const {
    isAuthenticated,
    isGuest,
    user,
    register,
    loginWithOAuth,
    isLoading,
    refreshUser,
  } = useAuthStore();
  const {
    profile,
    preferences,
    notifications,
    privacy,
    loadRemoteProfile,
    updateProfile,
    updatePreferences,
    updateNotifications,
    updatePrivacy,
  } = useProfileStore();

  const initialStep = !isAuthenticated || isGuest
    ? 1
    : Math.min(Math.max((user?.onboardingStep && user.onboardingStep > 1 ? user.onboardingStep : 2), 2), TOTAL_STEPS);
  const [step, setStep] = useState(initialStep);
  const [error, setError] = useState("");

  const [account, setAccount] = useState({ email: "", password: "", confirm: "" });
  const [verificationPending, setVerificationPending] = useState(false);
  const [verificationEmail, setVerificationEmail] = useState("");
  const [verificationCode, setVerificationCode] = useState("");
  const [verificationMessage, setVerificationMessage] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [resendingCode, setResendingCode] = useState(false);
  const [identity, setIdentity] = useState<ProfileData>(() => ({
    ...profile,
    name: profile.name || user?.name || "",
    email: profile.email || user?.email || "",
    avatar: profile.avatar || user?.avatar || "",
    timezone: profile.timezone || browserTimezone(),
    language: profile.language || browserLanguage(),
  }));
  const [prefs, setPrefs] = useState<TravelPreferences>(preferences);
  const [notify, setNotify] = useState<NotificationSettings>(notifications);
  const [privacyDraft, setPrivacyDraft] = useState<PrivacySettings>(privacy);

  useEffect(() => {
    if (!isAuthenticated || isGuest) return;
    void loadRemoteProfile().then(() => {
      const state = useProfileStore.getState();
      setIdentity((current) => ({
        ...current,
        ...state.profile,
        name: state.profile.name || user?.name || current.name,
        email: state.profile.email || user?.email || current.email,
        avatar: state.profile.avatar || user?.avatar || current.avatar,
        timezone: state.profile.timezone || browserTimezone(),
        language: state.profile.language || browserLanguage(),
      }));
      setPrefs(state.preferences);
      setNotify(state.notifications);
      setPrivacyDraft(state.privacy);
    });
  }, [isAuthenticated, isGuest, loadRemoteProfile, user?.avatar, user?.email, user?.name]);

  useEffect(() => {
    if (!isHydratedRedirect()) return;
    if (isAuthenticated && !isGuest && user?.profileComplete) {
      router.replace(redirect ?? "/dashboard/trips");
    }
  }, [isAuthenticated, isGuest, user?.profileComplete, redirect, router]);

  function isHydratedRedirect() {
    return useAuthStore.getState().isHydrated;
  }

  const stepLabel = useMemo(() => {
    const labels = [
      t("registration.stepAccount"),
      t("registration.stepIdentity"),
      t("registration.stepPreferences"),
      t("registration.stepPrivacy"),
      t("registration.stepWelcome"),
    ];
    return labels[step - 1] ?? "";
  }, [step, t]);

  async function persistOnboardingStep(nextStep: number) {
    try {
      const remote = await api.patch<RemoteProfilePayload>("/profile/onboarding", { step: nextStep });
      useAuthStore.setState((state) => ({
        user: state.user ? { ...state.user, onboardingStep: remote.onboardingStep ?? nextStep } : state.user,
      }));
    } catch {
      // Local step progression still works when offline.
    }
  }

  async function saveIdentity() {
    if (!identity.name.trim()) throw new Error(t("registration.nameRequired"));
    if (!identity.homeCity.trim()) throw new Error(t("registration.homeCityRequired"));
    if (!identity.language.trim()) throw new Error(t("registration.languageRequired"));
    if (!identity.timezone.trim()) throw new Error(t("registration.timezoneRequired"));
    updateProfile(identity);
    await api.patch("/profile", { profile: identity }).catch(() => undefined);
    if (identity.avatar) {
      useAuthStore.setState((state) => ({
        user: state.user ? { ...state.user, avatar: identity.avatar, name: identity.name } : state.user,
      }));
    }
  }

  async function handleAvatarChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const avatar = await readFileAsDataUrl(file);
    setIdentity((current) => ({ ...current, avatar }));
  }

  async function savePreferences() {
    updatePreferences(prefs);
    await api.patch("/profile", { preferences: prefs }).catch(() => undefined);
  }

  async function savePrivacy() {
    updateNotifications(notify);
    updatePrivacy(privacyDraft);
    await api.patch("/profile", { notifications: notify, privacy: privacyDraft }).catch(() => undefined);
  }

  async function completeRegistration() {
    const remote = await api.post<RemoteProfilePayload>("/profile/complete");
    await refreshUser();
    useAuthStore.setState((state) => ({
      user: state.user
        ? {
            ...state.user,
            profileComplete: remote.profileComplete ?? true,
            onboardingStep: remote.onboardingStep ?? TOTAL_STEPS,
          }
        : state.user,
    }));
    showToast.success(t("registration.welcomeDone"));
    router.replace(postAuthPath(useAuthStore.getState().user, redirect));
  }

  async function handleAccountSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setVerificationMessage("");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(account.email)) {
      setError(t("auth.validEmail"));
      return;
    }
    if (account.password.length < 8) {
      setError(t("auth.minChars", { n: 8 }));
      return;
    }
    if (account.password !== account.confirm) {
      setError(t("registration.passwordMismatch"));
      return;
    }
    try {
      const result = await register(account.email.trim(), account.password, account.email.split("@")[0] || "Traveler");
      if (result.verificationRequired) {
        const nextEmail = result.email ?? account.email.trim().toLowerCase();
        setVerificationEmail(nextEmail);
        setVerificationCode("");
        setVerificationPending(true);
        setVerificationMessage(result.message ?? t("auth.verifyCodeSent", "Код отправлен на почту."));
        setAccount((current) => ({ ...current, email: nextEmail }));
        return;
      }
      setIdentity((current) => ({
        ...current,
        email: account.email.trim(),
        name: current.name || account.email.split("@")[0] || "",
      }));
      const next = 2;
      setStep(next);
      await persistOnboardingStep(next);
    } catch (err) {
      setError((err as Error).message || t("auth.errorGeneric"));
    }
  }

  async function handleVerificationSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setVerificationMessage("");
    if (!/^\d{6}$/.test(verificationCode)) {
      setError(t("auth.verifyCodeInvalid", "Введите 6 цифр из письма."));
      return;
    }

    setVerifying(true);
    try {
      const res = await fetch("/api/auth/verify-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ email: verificationEmail || account.email.trim(), code: verificationCode }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? t("auth.verifyError"));
      loginWithOAuth(data);
      const verifiedEmail = data.user?.email ?? verificationEmail ?? account.email.trim();
      setIdentity((current) => ({
        ...current,
        email: verifiedEmail,
        name: current.name || data.user?.name || verifiedEmail.split("@")[0] || "",
        avatar: current.avatar || data.user?.avatar || "",
      }));
      setVerificationPending(false);
      const next = 2;
      setStep(next);
      await persistOnboardingStep(next);
    } catch (err) {
      setError((err as Error).message || t("auth.verifyError"));
    } finally {
      setVerifying(false);
    }
  }

  async function handleResendVerificationCode() {
    setError("");
    setVerificationMessage("");
    setResendingCode(true);
    try {
      const res = await fetch("/api/auth/resend-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ email: verificationEmail || account.email.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? t("auth.verifyError"));
      setVerificationMessage(data.message ?? t("auth.verifyCodeSent", "Новый код отправлен."));
      setVerificationCode("");
    } catch (err) {
      setError((err as Error).message || t("auth.verifyError"));
    } finally {
      setResendingCode(false);
    }
  }

  async function goNext() {
    setError("");
    try {
      if (step === 1) return;
      if (step === 2) await saveIdentity();
      if (step === 3) await savePreferences();
      if (step === 4) await savePrivacy();
      if (step === 5) {
        await completeRegistration();
        return;
      }
      const next = step + 1;
      setStep(next);
      await persistOnboardingStep(next);
    } catch (err) {
      setError((err as Error).message || t("auth.errorGeneric"));
    }
  }

  function goBack() {
    setError("");
    if (step === 1 && verificationPending) {
      setVerificationPending(false);
      setVerificationCode("");
      setVerificationMessage("");
      return;
    }
    if (step <= 1) {
      router.push("/auth");
      return;
    }
    if (step === 2 && (!isAuthenticated || isGuest)) {
      setStep(1);
      return;
    }
    setStep((current) => Math.max(isAuthenticated && !isGuest ? 2 : 1, current - 1));
  }

  const nextDisabled =
    step === 1 ||
    (step === 2 && (!identity.name.trim() || !identity.homeCity.trim() || !identity.language.trim() || !identity.timezone.trim()));

  return (
    <AuthExperienceShell
      currentStep={step}
      totalSteps={TOTAL_STEPS}
      stepLabel={stepLabel}
      onBack={goBack}
      onNext={() => void goNext()}
      backDisabled={false}
      nextDisabled={nextDisabled}
      nextLabel={step === TOTAL_STEPS ? t("registration.finish") : t("onboarding.next")}
      hideNext={step === 1}
      hideAlesyaFab={step === TOTAL_STEPS}
      alesyaContext={{ registrationStep: step }}
      wide={step >= 2 && step <= 4}
    >
      {step === 1 && (
        <form className={styles.stepPanel} onSubmit={verificationPending ? handleVerificationSubmit : handleAccountSubmit}>
          <div className={styles.stepIntro}>
            <h1>
              {verificationPending
                ? t("auth.verifyCodeTitle", "Введите код из письма")
                : t("registration.accountTitle")}
            </h1>
            <p>
              {verificationPending
                ? t("auth.verifyCodeSub", "Мы отправили 6-значный код на вашу электронную почту.")
                : t("registration.accountSub")}
            </p>
          </div>
          {!verificationPending ? (
            <div className={styles.formGrid}>
              <Input
                label={t("auth.email")}
                type="email"
                value={account.email}
                onChange={(event) => setAccount({ ...account, email: event.target.value })}
                autoComplete="email"
                required
              />
              <Input
                label={t("auth.password")}
                type="password"
                value={account.password}
                onChange={(event) => setAccount({ ...account, password: event.target.value })}
                autoComplete="new-password"
                required
              />
              <Input
                label={t("auth.confirmPassword")}
                type="password"
                value={account.confirm}
                onChange={(event) => setAccount({ ...account, confirm: event.target.value })}
                autoComplete="new-password"
                required
              />
            </div>
          ) : (
            <div className={styles.verificationPanel}>
              <div className={styles.verificationBadge}>
                <ShieldCheck size={18} />
                <span>{verificationEmail || account.email}</span>
              </div>
              <Input
                label={t("auth.verifyCodeLabel", "Код подтверждения")}
                value={verificationCode}
                onChange={(event) => setVerificationCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="000000"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                fieldSize="lg"
                required
              />
              {verificationMessage && <p className={formStyles.noticeSuccess}>{verificationMessage}</p>}
            </div>
          )}
          {error && <p className={styles.error}>{error}</p>}
          <div className={styles.submitRow}>
            <Button
              type="submit"
              variant="primary"
              disabled={isLoading || verifying}
              isLoading={isLoading || verifying}
            >
              {verificationPending
                ? t("auth.verifyCodeSubmit", "Подтвердить email")
                : isLoading
                  ? t("registration.creating")
                  : t("registration.createAccount")}
            </Button>
            {verificationPending && (
              <Button
                type="button"
                variant="ghost"
                leftIcon={<RotateCcw size={16} />}
                disabled={resendingCode || verifying}
                isLoading={resendingCode}
                onClick={() => void handleResendVerificationCode()}
              >
                {t("auth.verifyCodeResend", "Отправить код еще раз")}
              </Button>
            )}
          </div>
          <p className={formStyles.footerHint}>
            {t("auth.hasAccount")}{" "}
            <Link href="/auth">{t("auth.signIn")}</Link>
          </p>
        </form>
      )}

      {step === 2 && (
        <form
          className={styles.stepPanel}
          onSubmit={(event) => {
            event.preventDefault();
            void goNext();
          }}
        >
          <div className={styles.stepIntro}>
            <h1>{t("registration.identityTitle")}</h1>
            <p>{t("registration.identitySub")}</p>
          </div>
          <div className={styles.avatarSection}>
            <label className={styles.avatarPicker}>
              <i
                style={{
                  backgroundImage: identity.avatar
                    ? `url("${identity.avatar}")`
                    : undefined,
                }}
                aria-label={t("registration.avatarLabel")}
              />
              <span><Camera size={18} /></span>
              <input type="file" accept="image/*" onChange={(event) => void handleAvatarChange(event)} />
              <small>{t("registration.avatarHint")}</small>
            </label>
          </div>
          <div className={cn(styles.formGrid, styles.formGridTwoCol)}>
            <Input
              label={t("auth.name")}
              value={identity.name}
              onChange={(event) => setIdentity({ ...identity, name: event.target.value })}
            />
            <Input
              label={t("auth.email")}
              type="email"
              value={identity.email}
              onChange={(event) => setIdentity({ ...identity, email: event.target.value })}
              readOnly={Boolean(account.email.trim() || user?.email)}
              disabled={Boolean(account.email.trim() || user?.email)}
            />
            <Input
              label={t("registration.homeCity")}
              value={identity.homeCity}
              onChange={(event) => setIdentity({ ...identity, homeCity: event.target.value })}
              placeholder={t("registration.homeCityPlaceholder")}
            />
            <Input
              label={t("registration.language")}
              value={identity.language}
              onChange={(event) => setIdentity({ ...identity, language: event.target.value })}
            />
            <div className={styles.fullWidth}>
              <Input
                label={t("registration.timezone")}
                value={identity.timezone}
                onChange={(event) => setIdentity({ ...identity, timezone: event.target.value })}
              />
            </div>
            <div className={styles.fullWidth}>
              <Textarea
                label={t("registration.bio")}
                value={identity.bio}
                onChange={(event) => setIdentity({ ...identity, bio: event.target.value })}
                rows={3}
              />
            </div>
          </div>
          {error && <p className={styles.error}>{error}</p>}
        </form>
      )}

      {step === 3 && (
        <form
          className={styles.stepPanel}
          onSubmit={(event) => {
            event.preventDefault();
            void goNext();
          }}
        >
          <div className={styles.stepIntro}>
            <h1>{t("registration.preferencesTitle")}</h1>
            <p>{t("registration.preferencesSub")}</p>
          </div>
          <div className={styles.formGrid}>
            <Input
              label={t("registration.food")}
              value={prefs.food}
              onChange={(event) => setPrefs({ ...prefs, food: event.target.value })}
            />
            <div className={cn(styles.formGrid, styles.formGridTwoCol)}>
              <Select
                label={t("registration.activityLevel")}
                value={prefs.activityLevel}
                onChange={(event) => setPrefs({ ...prefs, activityLevel: event.target.value as TravelPreferences["activityLevel"] })}
              >
                <option value="Low">{t("registration.activityLow", "Low")}</option>
                <option value="Medium">{t("registration.activityMedium", "Medium")}</option>
                <option value="High">{t("registration.activityHigh", "High")}</option>
              </Select>
              <Select
                label={t("registration.pace")}
                value={prefs.pace}
                onChange={(event) => setPrefs({ ...prefs, pace: event.target.value as TravelPreferences["pace"] })}
              >
                <option value="Relaxed">{t("registration.paceRelaxed", "Relaxed")}</option>
                <option value="Balanced">{t("registration.paceBalanced", "Balanced")}</option>
                <option value="Packed">{t("registration.pacePacked", "Packed")}</option>
              </Select>
            </div>
            <Select
              label={t("registration.budgetStyle")}
              value={prefs.budgetStyle}
              onChange={(event) => setPrefs({ ...prefs, budgetStyle: event.target.value as TravelPreferences["budgetStyle"] })}
            >
              <option value="Saver">{t("registration.budgetSaver", "Saver")}</option>
              <option value="Balanced">{t("registration.budgetBalanced", "Balanced")}</option>
              <option value="Premium">{t("registration.budgetPremium", "Premium")}</option>
            </Select>
            <div>
              <span className={styles.transportLabel}>{t("registration.transport")}</span>
              <div className={styles.chipGrid}>
                {(["Train", "Bus", "Walking", "Car", "Flight", "Bike"] as const).map((item) => (
                  <button
                    key={item}
                    type="button"
                    className={cn(styles.chip, prefs.transport.includes(item) && styles.chipSelected)}
                    onClick={() =>
                      setPrefs((current) => ({
                        ...current,
                        transport: current.transport.includes(item)
                          ? current.transport.filter((value) => value !== item)
                          : [...current.transport, item],
                      }))
                    }
                  >
                    {t(`registration.transport${item}`, item)}
                  </button>
                ))}
              </div>
            </div>
          </div>
          {error && <p className={styles.error}>{error}</p>}
        </form>
      )}

      {step === 4 && (
        <form
          className={styles.stepPanel}
          onSubmit={(event) => {
            event.preventDefault();
            void goNext();
          }}
        >
          <div className={styles.stepIntro}>
            <h1>{t("registration.privacyTitle")}</h1>
            <p>{t("registration.privacySub")}</p>
          </div>
          <div className={styles.formGrid}>
            <div className={styles.toggleList}>
              {([
                ["email", t("registration.notifyEmail"), t("registration.notifyEmailDesc")],
                ["push", t("registration.notifyPush"), t("registration.notifyPushDesc")],
                ["tripReminders", t("registration.notifyTrips"), t("registration.notifyTripsDesc")],
                ["friendInvites", t("registration.notifyFriends"), t("registration.notifyFriendsDesc")],
                ["alesyaSuggestions", t("registration.notifyAlesya"), t("registration.notifyAlesyaDesc")],
              ] as const).map(([key, label, desc]) => (
                <button
                  key={key}
                  type="button"
                  className={styles.toggleRow}
                  onClick={() => setNotify((current) => ({ ...current, [key]: !current[key] }))}
                >
                  <span><strong>{label}</strong><small>{desc}</small></span>
                  <i className={cn(styles.switch, notify[key] && styles.switchOn)}><b /></i>
                </button>
              ))}
            </div>
            <div className={cn(styles.formGrid, styles.formGridTwoCol)}>
              <Select
                label={t("registration.profileVisibility")}
                value={privacyDraft.profileVisibility}
                onChange={(event) => setPrivacyDraft({ ...privacyDraft, profileVisibility: event.target.value as PrivacySettings["profileVisibility"] })}
              >
                <option value="Public">{t("registration.visibilityPublic", "Public")}</option>
                <option value="Friends">{t("registration.visibilityFriends", "Friends")}</option>
                <option value="Private">{t("registration.visibilityPrivate", "Private")}</option>
              </Select>
              <Select
                label={t("registration.tripsVisibility")}
                value={privacyDraft.sharedTripsVisibility}
                onChange={(event) => setPrivacyDraft({ ...privacyDraft, sharedTripsVisibility: event.target.value as PrivacySettings["sharedTripsVisibility"] })}
              >
                <option value="Friends">{t("registration.visibilityFriends", "Friends")}</option>
                <option value="Invite-only">{t("registration.visibilityInviteOnly", "Invite-only")}</option>
                <option value="Private">{t("registration.visibilityPrivate", "Private")}</option>
              </Select>
            </div>
          </div>
          {error && <p className={styles.error}>{error}</p>}
        </form>
      )}

      {step === 5 && (
        <form
          className={styles.welcomePanel}
          onSubmit={(event) => {
            event.preventDefault();
            void goNext();
          }}
        >
          {identity.avatar ? (
            <div
              className={styles.welcomeAvatar}
              style={{ backgroundImage: `url("${identity.avatar}")` }}
              aria-hidden
            />
          ) : (
            <div className={styles.welcomeIcon}><Sparkles size={34} /></div>
          )}
          <div className={styles.welcomeIntro}>
            <h1>{t("registration.welcomeTitle", { name: identity.name || user?.name || "" })}</h1>
            <p>{t("registration.welcomeSub")}</p>
          </div>
          <p className={styles.welcomeHint}>
            <CheckCircle2 size={18} />
            {t("registration.welcomeHint")}
          </p>
          {error && <p className={styles.error}>{error}</p>}
        </form>
      )}
    </AuthExperienceShell>
  );
}
