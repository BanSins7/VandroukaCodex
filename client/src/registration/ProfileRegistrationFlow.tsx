"use client";

import { type ChangeEvent, type FormEvent, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslation } from "react-i18next";
import globalI18n from "@/i18n/config";
import { Camera, CheckCircle2, RotateCcw, ShieldCheck, Sparkles } from "lucide-react";
import { AuthExperienceShell } from "@/components/auth/AuthPageShell";
import { Button, Input, Select, Textarea } from "@/components/ui";
import { api } from "@/lib/apiClient";
import { authErrorMessage } from "@/lib/authErrorMessage";
import { postAuthPath, safePostAuthRedirect } from "@/lib/postAuthRedirect";
import { getTimezoneOptions } from "@/lib/timezones";
import { showToast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/authStore";
import {
  type NotificationSettings,
  type PrivacySettings,
  type ProfileData,
  useProfileStore,
} from "@/store/profileStore";
import Link from "next/link";
import formStyles from "@/components/auth/AuthFormShared.module.scss";
import styles from "./ProfileRegistrationFlow.module.scss";
import {
  LOCALE_LABELS,
  getBrowserLocale,
  isSupportedLocale,
  persistLocale,
  withLocale,
  type AppLocale,
} from "@/i18n/locales";

const TOTAL_STEPS = 4;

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

function browserLanguage(): AppLocale {
  return getBrowserLocale() ?? "ru";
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
  const { t, i18n } = useTranslation();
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
    uploadAvatar,
  } = useAuthStore();
  const {
    profile,
    notifications,
    privacy,
    loadRemoteProfile,
  } = useProfileStore();

  const initialStep = !isAuthenticated || isGuest
    ? 1
    : Math.min(Math.max((user?.onboardingStep && user.onboardingStep > 1 ? user.onboardingStep : 2), 2), TOTAL_STEPS);
  const [step, setStep] = useState(initialStep);
  const [error, setError] = useState("");

  const [account, setAccount] = useState({ email: "", password: "", confirm: "" });
  const [verificationPending, setVerificationPending] = useState(false);
  const [verificationEmail, setVerificationEmail] = useState("");
  const [registrationId, setRegistrationId] = useState<string>();
  const [verificationCode, setVerificationCode] = useState("");
  const [verificationMessage, setVerificationMessage] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [sendingCodeAgain, setSendingCodeAgain] = useState(false);
  const [identity, setIdentity] = useState<ProfileData>(() => ({
    ...profile,
    name: profile.name || user?.name || "",
    email: profile.email || user?.email || "",
    avatar: profile.avatar || user?.avatar || "",
    timezone: profile.timezone || browserTimezone(),
    language: profile.language || browserLanguage(),
  }));
  const [notify, setNotify] = useState<NotificationSettings>(notifications);
  const [privacyDraft, setPrivacyDraft] = useState<PrivacySettings>(privacy);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const timezoneOptions = useMemo(() => getTimezoneOptions(identity.timezone), [identity.timezone]);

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

    const remote = await api.patch<{ profile?: ProfileData }>("/profile", { profile: identity });
    const saved = remote.profile ? { ...identity, ...remote.profile } : identity;
    useProfileStore.setState((state) => ({
      profile: { ...state.profile, ...saved },
      deletedAt: null,
    }));
    setIdentity(saved);
    if (isSupportedLocale(saved.language)) {
      persistLocale(saved.language);
      await Promise.all([
        i18n.language === saved.language ? Promise.resolve() : i18n.changeLanguage(saved.language),
        globalI18n.language === saved.language ? Promise.resolve() : globalI18n.changeLanguage(saved.language),
      ]);
      if (typeof window !== "undefined") {
        const currentPath = `${window.location.pathname}${window.location.search}${window.location.hash}`;
        router.replace(withLocale(currentPath, saved.language));
      }
    }
    useAuthStore.setState((state) => ({
      user: state.user
        ? { ...state.user, avatar: saved.avatar || state.user.avatar, name: saved.name, email: saved.email }
        : state.user,
    }));
  }

  async function handleAvatarChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    setError("");
    const previous = identity.avatar;
    try {
      const preview = await readFileAsDataUrl(file);
      setIdentity((current) => ({ ...current, avatar: preview }));
      setAvatarUploading(true);
      const avatar = await uploadAvatar(file);
      setIdentity((current) => ({ ...current, avatar }));
    } catch (err) {
      setIdentity((current) => ({ ...current, avatar: previous }));
      setError(err instanceof Error ? err.message : t("profile.avatarUploadError"));
    } finally {
      setAvatarUploading(false);
      event.target.value = "";
    }
  }

  async function savePrivacy() {
    const remote = await api.patch<{ notifications?: NotificationSettings; privacy?: PrivacySettings }>(
      "/profile",
      { notifications: notify, privacy: privacyDraft },
    );
    useProfileStore.setState((state) => ({
      notifications: { ...state.notifications, ...(remote.notifications ?? notify) },
      privacy: { ...state.privacy, ...(remote.privacy ?? privacyDraft) },
    }));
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
    const selectedLanguage = useProfileStore.getState().profile.language;
    const selectedLocale = isSupportedLocale(selectedLanguage) ? selectedLanguage : browserLanguage();
    persistLocale(selectedLocale);
    await Promise.all([
      i18n.language === selectedLocale ? Promise.resolve() : i18n.changeLanguage(selectedLocale),
      globalI18n.language === selectedLocale ? Promise.resolve() : globalI18n.changeLanguage(selectedLocale),
    ]);
    showToast.success(i18n.getFixedT(selectedLocale)("registration.welcomeDone"));
    router.replace(withLocale(postAuthPath(useAuthStore.getState().user, redirect), selectedLocale));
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
        setRegistrationId(result.registrationId);
        setVerificationCode("");
        setVerificationPending(true);
        setVerificationMessage(result.message ?? t("auth.verifyCodeSent"));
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
      setError(authErrorMessage(err, t));
    }
  }

  async function handleVerificationSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setVerificationMessage("");
    if (!/^\d{6}$/.test(verificationCode)) {
      setError(t("auth.verifyCodeInvalid"));
      return;
    }

    setVerifying(true);
    try {
      const res = await fetch("/api/auth/verify-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ email: verificationEmail || account.email.trim(), code: verificationCode, registrationId }),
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

  async function handleSendVerificationCodeAgain() {
    setError("");
    setVerificationMessage("");
    setSendingCodeAgain(true);
    try {
      const res = await fetch("/api/auth/verification-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ email: verificationEmail || account.email.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? t("auth.verifyError"));
      setVerificationMessage(data.message ?? t("auth.verifyCodeSent"));
      setVerificationCode("");
    } catch (err) {
      setError((err as Error).message || t("auth.verifyError"));
    } finally {
      setSendingCodeAgain(false);
    }
  }

  async function goNext() {
    setError("");
    try {
      if (step === 1) return;
      if (step === 2) await saveIdentity();
      if (step === 3) await savePrivacy();
      if (step === 4) {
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
    avatarUploading ||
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
      wide={step >= 2 && step <= 3}
    >
      {step === 1 && (
        <form className={styles.stepPanel} onSubmit={verificationPending ? handleVerificationSubmit : handleAccountSubmit}>
          <div className={styles.stepIntro}>
            <h1>
              {verificationPending
                ? t("auth.verifyCodeTitle")
                : t("registration.accountTitle")}
            </h1>
            <p>
              {verificationPending
                ? t("auth.verifyCodeSub")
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
                label={t("auth.verifyCodeLabel")}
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
          {error && <p className={styles.error} role="alert">{error}</p>}
          {!verificationPending ? (
            <div className={styles.submitRow}>
              <Button
                type="submit"
                variant="primary"
                disabled={isLoading || verifying}
                isLoading={isLoading || verifying}
              >
                {isLoading ? t("registration.creating") : t("registration.createAccount")}
              </Button>
            </div>
          ) : (
            <>
              <Button
                type="submit"
                variant="primary"
                block
                disabled={isLoading || verifying}
                isLoading={isLoading || verifying}
              >
                {t("auth.verifyCodeSubmit")}
              </Button>
              <div className={formStyles.inlineActions}>
                <Button
                  type="button"
                  variant="ghost"
                  leftIcon={<RotateCcw size={16} />}
                  disabled={sendingCodeAgain || verifying}
                  isLoading={sendingCodeAgain}
                  onClick={() => void handleSendVerificationCodeAgain()}
                >
                  {t("auth.verifyCodeSendAgain")}
                </Button>
              </div>
            </>
          )}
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
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => void handleAvatarChange(event)} />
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
            <Select
              label={t("registration.language")}
              value={identity.language}
              onChange={(event) =>
                setIdentity({
                  ...identity,
                  language: isSupportedLocale(event.target.value)
                    ? event.target.value
                    : "",
                })
              }
            >
              {Object.entries(LOCALE_LABELS).map(([code, option]) => (
                <option key={code} value={code}>{option.name}</option>
              ))}
            </Select>
            <div className={styles.fullWidth}>
              <Select
                label={t("registration.timezone")}
                value={identity.timezone}
                onChange={(event) => setIdentity({ ...identity, timezone: event.target.value })}
              >
                {timezoneOptions.map((timezone) => (
                  <option key={timezone} value={timezone}>{timezone}</option>
                ))}
              </Select>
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
          {error && <p className={styles.error} role="alert">{error}</p>}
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
                <option value="Public">{t("registration.visibilityPublic")}</option>
                <option value="Friends">{t("registration.visibilityFriends")}</option>
                <option value="Private">{t("registration.visibilityPrivate")}</option>
              </Select>
              <Select
                label={t("registration.tripsVisibility")}
                value={privacyDraft.sharedTripsVisibility}
                onChange={(event) => setPrivacyDraft({ ...privacyDraft, sharedTripsVisibility: event.target.value as PrivacySettings["sharedTripsVisibility"] })}
              >
                <option value="Friends">{t("registration.visibilityFriends")}</option>
                <option value="Invite-only">{t("registration.visibilityInviteOnly")}</option>
                <option value="Private">{t("registration.visibilityPrivate")}</option>
              </Select>
            </div>
          </div>
          {error && <p className={styles.error} role="alert">{error}</p>}
        </form>
      )}

      {step === 4 && (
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
          {error && <p className={styles.error} role="alert">{error}</p>}
        </form>
      )}
    </AuthExperienceShell>
  );
}
