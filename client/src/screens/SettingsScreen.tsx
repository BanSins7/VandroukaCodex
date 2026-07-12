"use client";

import { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { AlertTriangle, Check, CreditCard, Eye, EyeOff, Lock, LogOut, Monitor, Moon, SlidersHorizontal, Sparkles, Sun, User } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { Button, Switch, Badge } from "../components/ui";
import { LanguageSwitcher } from "../components/LanguageSwitcher";
import { ONBOARDING_DONE_KEY } from "../components/OnboardingTour";
import { DEFAULT_LOCALE, getLocaleFromPath, withLocale } from "../i18n/locales";
import { useAuthStore } from "../store/authStore";
import { useProfileStore } from "../store/profileStore";
import { useSubscriptionStore } from "../store/subscriptionStore";
import { ACCENT_OPTIONS, useTheme, type AccentPreference } from "../contexts/ThemeContext";
import { SubscriptionTier } from "../types/subscription";
import { showToast } from "../lib/toast";
import { subscriptionTierBenefits, subscriptionTierName } from "../lib/subscriptionI18n";
import { useTranslation } from "react-i18next";
import { api, ApiError } from "../lib/apiClient";
import { cn } from "../lib/utils";
import styles from "./SettingsScreen.module.scss";

// ── Confirm dialog ────────────────────────────────────────────────────────────

interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

function ConfirmDialog({ isOpen, title, message, confirmLabel, danger, onConfirm, onCancel }: ConfirmDialogProps) {
  const { t } = useTranslation();

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className={styles.dialogOverlay}
          onClick={onCancel}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={{ duration: 0.15 }}
            className={styles.dialog}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.dialogIcon}>
              <AlertTriangle size={22} className={danger ? styles.dialogIconDanger : styles.dialogIconWarn} />
            </div>
            <h3 className={styles.dialogTitle}>{title}</h3>
            <p className={styles.dialogMessage}>{message}</p>
            <div className={styles.dialogActions}>
              <button type="button" className={styles.dialogCancel} onClick={onCancel}>
                {t("settings.cancel")}
              </button>
              <button
                type="button"
                className={cn(styles.dialogConfirm, danger && styles.dialogConfirmDanger)}
                onClick={onConfirm}
              >
                {confirmLabel}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// ── Change password form ──────────────────────────────────────────────────────

function ChangePasswordForm({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNext, setShowNext] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!current) errs.current = t("settingsExtra.currentPasswordRequired");
    if (next.length < 8) errs.next = t("settingsExtra.minChars");
    else if (!/[A-ZА-ЯЁ]/.test(next)) errs.next = t("settingsExtra.needUppercase");
    else if (!/[0-9]/.test(next)) errs.next = t("settingsExtra.needDigit");
    if (next !== confirm) errs.confirm = t("settingsExtra.passwordsMismatch");
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setIsLoading(true);
    try {
      await api.post("/auth/change-password", { currentPassword: current, newPassword: next });
      showToast.success(t("settingsExtra.passwordChanged"));
      onClose();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : t("settingsExtra.changeError");
      setErrors({ current: msg });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className={styles.passwordForm} noValidate>
      <div className={styles.passwordField}>
        <label className={styles.passwordLabel}>{t("settingsExtra.currentPassword")}</label>
        <div className={styles.passwordInput}>
          <input
            type={showCurrent ? "text" : "password"}
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            className={cn(styles.input, errors.current && styles.inputError)}
            placeholder="••••••••"
            autoComplete="current-password"
          />
          <button type="button" className={styles.eyeBtn} onClick={() => setShowCurrent(v => !v)}>
            {showCurrent ? <EyeOff size={14} /> : <Eye size={14} />}
          </button>
        </div>
        {errors.current && <span className={styles.fieldError}>{errors.current}</span>}
      </div>

      <div className={styles.passwordField}>
        <label className={styles.passwordLabel}>{t("settingsExtra.newPassword")}</label>
        <div className={styles.passwordInput}>
          <input
            type={showNext ? "text" : "password"}
            value={next}
            onChange={(e) => setNext(e.target.value)}
            className={cn(styles.input, errors.next && styles.inputError)}
            placeholder="••••••••"
            autoComplete="new-password"
          />
          <button type="button" className={styles.eyeBtn} onClick={() => setShowNext(v => !v)}>
            {showNext ? <EyeOff size={14} /> : <Eye size={14} />}
          </button>
        </div>
        {errors.next && <span className={styles.fieldError}>{errors.next}</span>}
      </div>

      <div className={styles.passwordField}>
        <label className={styles.passwordLabel}>{t("settingsExtra.repeatPassword")}</label>
        <div className={styles.passwordInput}>
          <input
            type="password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            className={cn(styles.input, errors.confirm && styles.inputError)}
            placeholder="••••••••"
            autoComplete="new-password"
          />
        </div>
        {errors.confirm && <span className={styles.fieldError}>{errors.confirm}</span>}
      </div>

      <div className={styles.passwordActions}>
        <button type="button" className={styles.cancelBtn} onClick={onClose}>{t("settings.cancel")}</button>
        <button type="submit" className={styles.saveBtn} disabled={isLoading}>
          {isLoading ? t("settingsExtra.saving") : t("settingsExtra.savePassword")}
        </button>
      </div>
    </form>
  );
}

const CURRENCIES = ["BYN", "EUR", "USD", "RUB"] as const;
type Currency = (typeof CURRENCIES)[number];

type SettingsSection = "account" | "preferences" | "subscription" | "danger";

// ── Main component ────────────────────────────────────────────────────────────

export function SettingsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const pathname = usePathname();
  const locale = getLocaleFromPath(pathname ?? "/") ?? DEFAULT_LOCALE;
  const { user, logout, updateProfile, isGuest, isAuthenticated } = useAuthStore();
  const { notifications, updateNotifications, loadRemoteProfile } = useProfileStore();
  const { tier, setTier } = useSubscriptionStore();
  const { preference, accent, setPreference, setAccent } = useTheme();

  useEffect(() => {
    if (isAuthenticated && !isGuest) {
      void loadRemoteProfile();
    }
  }, [isAuthenticated, isGuest, loadRemoteProfile]);

  const handleStartTour = () => {
    try { localStorage.removeItem(ONBOARDING_DONE_KEY); } catch { /* noop */ }
    router.push(withLocale("/dashboard/chat", locale));
  };

  const [activeSection, setActiveSection] = useState<SettingsSection>("account");
  const [editingName, setEditingName] = useState(false);
  const [newName, setNewName] = useState(user?.name ?? "");
  const [savingName, setSavingName] = useState(false);
  const [showPasswordForm, setShowPasswordForm] = useState(false);

  const [currency, setCurrency] = useState<Currency>(
    () => (typeof window !== "undefined" ? (localStorage.getItem("payment-currency") as Currency) ?? "EUR" : "EUR")
  );

  useEffect(() => {
    if (!editingName) {
      setNewName(user?.name ?? "");
    }
  }, [user?.name, editingName]);

  const handleNotificationChange = (key: "email" | "push", value: boolean) => {
    updateNotifications({ [key]: value });
    showToast.success(t("settings.notificationsSaved"));
  };

  const handleCurrencyChange = (c: Currency) => {
    setCurrency(c);
    try { localStorage.setItem("payment-currency", c); } catch { /* noop */ }
  };

  // Confirm dialogs
  const [logoutConfirm, setLogoutConfirm] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [upgradeConfirm, setUpgradeConfirm] = useState<string | null>(null);

  const handleSaveName = async () => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    setSavingName(true);
    try {
      await updateProfile({ name: trimmed });
      setEditingName(false);
      showToast.success(t("settingsExtra.nameUpdated"));
    } catch (err) {
      showToast.error(err instanceof ApiError ? err.message : t("settingsExtra.nameUpdateError"));
    } finally {
      setSavingName(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    showToast.success(t("auth.logout"));
    router.replace(withLocale("/auth", locale));
  };

  const [deletingAccount, setDeletingAccount] = useState(false);
  const [upgradingPlan, setUpgradingPlan] = useState(false);

  const handleDeleteAccount = async () => {
    setDeletingAccount(true);
    try {
      await api.delete("/auth/me");
      await logout();
      router.push(withLocale("/", locale));
    } catch (err) {
      showToast.error(err instanceof ApiError ? err.message : t("settingsExtra.deleteAccountError"));
    } finally {
      setDeletingAccount(false);
      setDeleteConfirm(false);
    }
  };

  const handleChangePlan = async (planId: string) => {
    const plan = plans.find((p) => p.id === planId);
    if (!plan || plan.price === 0) {
      setTier(planId as SubscriptionTier);
      showToast.success(t("settingsExtra.planChanged", { plan: plan?.name ?? planId }));
      setUpgradeConfirm(null);
      return;
    }
    setUpgradingPlan(true);
    try {
      const data = await api.post<{ redirectUrl: string }>("/payments/checkout", {
        kind: "subscription",
        planTier: planId,
        amount: plan.price,
        currency,
      });
      window.location.href = data.redirectUrl;
    } catch (err) {
      showToast.error(err instanceof ApiError ? err.message : t("settingsExtra.checkoutError"));
      setUpgradeConfirm(null);
    } finally {
      setUpgradingPlan(false);
    }
  };

  const plans = [
    {
      id: SubscriptionTier.FREE,
      name: subscriptionTierName(t, SubscriptionTier.FREE),
      price: 0,
      features: subscriptionTierBenefits(t, SubscriptionTier.FREE),
    },
    {
      id: SubscriptionTier.PAID,
      name: subscriptionTierName(t, SubscriptionTier.PAID),
      price: 5,
      features: subscriptionTierBenefits(t, SubscriptionTier.PAID),
      featured: true,
    },
    {
      id: SubscriptionTier.ESCORT,
      name: subscriptionTierName(t, SubscriptionTier.ESCORT),
      price: 12,
      features: subscriptionTierBenefits(t, SubscriptionTier.ESCORT),
    },
  ];

  const upgradePlan = plans.find(p => p.id === upgradeConfirm);

  const navItems: { key: SettingsSection; icon: typeof User; label: string }[] = [
    { key: "account", icon: User, label: t("settings.account") },
    { key: "preferences", icon: SlidersHorizontal, label: t("settings.preferences") },
    { key: "subscription", icon: CreditCard, label: t("settings.subscription") },
    ...(!isGuest ? [{ key: "danger" as const, icon: AlertTriangle, label: t("settings.dangerZone") }] : []),
  ];

  const sectionLabel = navItems.find((item) => item.key === activeSection)?.label ?? t("settings.account");

  return (
    <div className={styles.screen}>
      <div className={styles.layout}>
        <aside className={styles.sidebar} aria-label={t("settings.title")}>
          <div className={styles.mobileTabs} role="tablist">
            {navItems.map(({ key, icon: Icon, label }) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={activeSection === key}
                className={activeSection === key ? `${styles.mobileTab} ${styles.mobileTabActive}` : styles.mobileTab}
                onClick={() => setActiveSection(key)}
              >
                <Icon size={14} aria-hidden />
                {label}
              </button>
            ))}
          </div>

          <div className={styles.navGroup}>
            <span className={styles.navGroupLabel}>{t("settings.navAccount")}</span>
            {navItems.map(({ key, icon: Icon, label }) => (
              <button
                key={key}
                type="button"
                className={activeSection === key ? `${styles.navItem} ${styles.navItemActive}` : styles.navItem}
                aria-current={activeSection === key ? "page" : undefined}
                onClick={() => setActiveSection(key)}
              >
                <Icon size={16} aria-hidden />
                {label}
              </button>
            ))}
          </div>
        </aside>

        <main className={styles.main}>
          <nav className={styles.breadcrumbs} aria-label={t("common.breadcrumb")}>
            <span>{t("settings.title")}</span>
            <span className={styles.breadcrumbSep} aria-hidden>›</span>
            <span>{sectionLabel}</span>
          </nav>

          <div className={styles.contentIntro}>
            <h1 className={styles.contentTitle}>{sectionLabel}</h1>
            {activeSection === "account" && (
              <p className={styles.sectionDesc}>{t("settings.account_desc")}</p>
            )}
            {activeSection === "preferences" && (
              <p className={styles.sectionDesc}>{t("settings.preferences_desc")}</p>
            )}
            {activeSection === "subscription" && (
              <p className={styles.sectionDesc}>{t("settings.subscription_desc")}</p>
            )}
            {activeSection === "danger" && (
              <p className={styles.sectionDesc}>{t("settings.dangerZone_desc")}</p>
            )}
          </div>

          {activeSection === "account" && (
            <section className={styles.section} aria-labelledby="settings-account">
              <h2 id="settings-account" className="sr-only">{t("settings.account")}</h2>

          <div className={styles.settingRow}>
            <div className={styles.settingInfo}>
              <h3>{t("settings.name")}</h3>
              {editingName ? (
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className={styles.input}
                  autoFocus
                  aria-label={t("settings.name")}
                  onKeyDown={(e) => { if (e.key === "Enter") handleSaveName(); if (e.key === "Escape") setEditingName(false); }}
                />
              ) : (
                <p>{user?.name ?? t("settings.notSpecified")}</p>
              )}
            </div>
            <div className={styles.settingControl}>
              {editingName ? (
                <>
                  <Button size="sm" onClick={() => void handleSaveName()} disabled={savingName}>
                    {savingName ? t("settingsExtra.saving") : t("settings.save")}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => { setEditingName(false); setNewName(user?.name ?? ""); }}>
                    {t("settings.cancel")}
                  </Button>
                </>
              ) : (
                <Button size="sm" variant="outline" onClick={() => setEditingName(true)}>
                  {t("settings.change")}
                </Button>
              )}
            </div>
          </div>

          {/* Email — read only */}
          <div className={styles.settingRow}>
            <div className={styles.settingInfo}>
              <h3>{t("settings.email")}</h3>
              <p>{user?.email ?? t("settings.notSpecified")}</p>
            </div>
            <div className={styles.settingControl}>
              <span className={styles.emailNote}>{t("settings.emailChangeNote")}</span>
            </div>
          </div>

          {/* Password */}
          {!isGuest && (
          <div className={styles.settingRow}>
            <div className={styles.settingInfo}>
              <h3>{t("settings.password")}</h3>
              <p>{t("settings.passwordDesc")}</p>
            </div>
            <div className={styles.settingControl}>
              <Button
                size="sm"
                variant="outline"
                leftIcon={<Lock size={14} />}
                onClick={() => setShowPasswordForm(v => !v)}
              >
                {showPasswordForm ? t("settings.cancel") : t("settings.change")}
              </Button>
            </div>
          </div>
          )}

          {!isGuest && (
          <AnimatePresence>
            {showPasswordForm && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                style={{ overflow: "hidden" }}
              >
                <ChangePasswordForm onClose={() => setShowPasswordForm(false)} />
              </motion.div>
            )}
          </AnimatePresence>
          )}

          {/* Logout — скрыт в гостевом режиме: гостю не из чего выходить. */}
          {!isGuest && (
            <div className={styles.settingRow}>
              <div className={styles.settingInfo}>
                <h3>{t("auth.logout")}</h3>
                <p>{t("settings.logoutDesc")}</p>
              </div>
              <div className={styles.settingControl}>
                <Button size="sm" variant="outline" leftIcon={<LogOut size={14} />} onClick={() => setLogoutConfirm(true)}>
                  {t("auth.logout")}
                </Button>
              </div>
            </div>
          )}
            </section>
          )}

          {activeSection === "preferences" && (
            <section className={styles.section} aria-labelledby="settings-preferences">
              <h2 id="settings-preferences" className="sr-only">{t("settings.preferences")}</h2>

          <div className={styles.settingRow}>
            <div className={styles.settingInfo}>
              <h3>{t("settings.language")}</h3>
              <p>{t("settings.chooseLanguage")}</p>
            </div>
            <div className={styles.settingControl}>
              <LanguageSwitcher />
            </div>
          </div>

          <div className={styles.settingRow}>
            <div className={styles.settingInfo}>
              <h3>{t("settings.themeLabel")}</h3>
              <p>{t("settings.themeDesc")}</p>
            </div>
            <div className={styles.settingControl}>
              <div className={styles.themeButtons}>
                {([["light", <Sun key="sun" size={16} />, t("settings.light")], ["dark", <Moon key="moon" size={16} />, t("settings.dark")], ["system", <Monitor key="monitor" size={16} />, t("settings.system")]] as const).map(([val, icon, label]) => (
                  <button
                    key={val}
                    type="button"
                    className={cn(styles.themeButton, preference === val && styles.active)}
                    onClick={() => setPreference(val)}
                    title={label}
                  >
                    {icon}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className={styles.settingRow}>
            <div className={styles.settingInfo}>
              <h3>{t("settings.accentColor")}</h3>
              <p>{t("settings.accentColorDesc")}</p>
            </div>
            <div className={cn(styles.settingControl, styles.settingControlWide)}>
              <div className={styles.accentGrid}>
                {(Object.keys(ACCENT_OPTIONS) as AccentPreference[]).map((key) => {
                  const option = ACCENT_OPTIONS[key];
                  return (
                    <button
                      key={key}
                      type="button"
                      className={cn(styles.accentButton, accent === key && styles.accentActive)}
                      onClick={() => setAccent(key)}
                      title={t("settings.accentCornflower")}
                      aria-label={t("settings.accentCornflower")}
                      aria-pressed={accent === key}
                    >
                      <span
                        className={styles.accentSwatch}
                        style={{
                          ["--accent-light" as string]: option.light.brand,
                          ["--accent-dark" as string]: option.dark.brand,
                        }}
                      />
                      {accent === key && <Check size={14} />}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className={styles.settingRow}>
            <div className={styles.settingInfo}>
              <h3>{t("settings.emailNotifications")}</h3>
              <p>{t("settings.emailNotifications_desc")}</p>
            </div>
            <div className={styles.settingControl}>
              <Switch checked={notifications.email} onChange={(v) => handleNotificationChange("email", v)} />
            </div>
          </div>

          <div className={styles.settingRow}>
            <div className={styles.settingInfo}>
              <h3>{t("settings.pushNotifications")}</h3>
              <p>{t("settings.pushNotifications_desc")}</p>
            </div>
            <div className={styles.settingControl}>
              <Switch checked={notifications.push} onChange={(v) => handleNotificationChange("push", v)} />
            </div>
          </div>

          <div className={styles.settingRow}>
            <div className={styles.settingInfo}>
              <h3>{t("settings.tour")}</h3>
              <p>{t("settings.tour_desc")}</p>
            </div>
            <div className={styles.settingControl}>
              <Button
                size="sm"
                variant="outline"
                leftIcon={<Sparkles size={14} />}
                onClick={handleStartTour}
              >
                {t("settings.tourStart")}
              </Button>
            </div>
          </div>
            </section>
          )}

          {activeSection === "subscription" && (
            <section className={styles.section} aria-labelledby="settings-subscription">
              <h2 id="settings-subscription" className="sr-only">{t("settings.subscription")}</h2>

        <div className={styles.planGrid}>
          {plans.map((plan) => {
            const isCurrent = tier === plan.id;
            return (
              <div key={plan.id} className={cn(styles.planCard, plan.featured && styles.featured)}>
                <div className={styles.planTop}>
                  <div className={styles.planInfo}>
                    <h3>{plan.name}</h3>
                    {plan.featured && <Badge tone="brand" size="sm" className={styles.planBadge}>{t("settings.popular")}</Badge>}
                  </div>
                  <div className={styles.planPrice}>
                    {plan.price === 0 ? t("settings.free") : <>{plan.price} €<span>{t("settings.perMonth")}</span></>}
                  </div>
                </div>
                <ul className={styles.planFeatures}>
                  {plan.features.map((f, i) => (
                    <li key={i}><Check /><span>{f}</span></li>
                  ))}
                </ul>
                {isCurrent ? (
                  <Button size="sm" variant="outline" disabled block>{t("settings.currentPlan")}</Button>
                ) : (
                  <Button
                    size="sm"
                    variant={plan.featured ? "primary" : "outline"}
                    block
                    onClick={() => setUpgradeConfirm(plan.id)}
                  >
                    {plan.price === 0 ? t("settings.switchTo") : t("settings.upgrade")}
                  </Button>
                )}
              </div>
            );
          })}
        </div>

          <div className={styles.settingRow}>
            <div className={styles.settingInfo}>
              <h3>{t("settings.paymentCurrency")}</h3>
              <p>{t("settings.paymentCurrencyDesc")}</p>
            </div>
            <div className={cn(styles.settingControl, styles.settingControlWide)}>
              <div className={styles.currencyGroup}>
                {CURRENCIES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={cn(styles.currencyPill, currency === c && styles.currencyPillActive)}
                    onClick={() => handleCurrencyChange(c)}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>
          </div>
            </section>
          )}

          {activeSection === "danger" && !isGuest && (
            <section className={styles.section} aria-labelledby="settings-danger">
              <h2 id="settings-danger" className="sr-only">{t("settings.dangerZone")}</h2>

            <div className={styles.settingRow}>
              <div className={styles.settingInfo}>
                <h3>{t("settings.deleteAccount")}</h3>
                <p>{t("settings.deleteAccount_desc")}</p>
              </div>
              <div className={styles.settingControl}>
                <Button size="sm" variant="danger" onClick={() => setDeleteConfirm(true)}>
                  {t("common.delete")}
                </Button>
              </div>
            </div>
            </section>
          )}
        </main>
      </div>

      {/* Confirm dialogs */}
      <ConfirmDialog
        isOpen={logoutConfirm}
        title={t("settingsExtra.logoutConfirmTitle")}
        message={t("settingsExtra.logoutConfirmMessage")}
        confirmLabel={t("settingsExtra.logoutConfirmLabel")}
        onConfirm={handleLogout}
        onCancel={() => setLogoutConfirm(false)}
      />

      <ConfirmDialog
        isOpen={deleteConfirm}
        title={t("settingsExtra.deleteConfirmTitle")}
        message={t("settingsExtra.deleteConfirmMessage")}
        confirmLabel={deletingAccount ? t("settingsExtra.deleting") : t("settingsExtra.deleteConfirmLabel")}
        danger
        onConfirm={handleDeleteAccount}
        onCancel={() => !deletingAccount && setDeleteConfirm(false)}
      />

      <ConfirmDialog
        isOpen={!!upgradeConfirm}
        title={t("settingsExtra.upgradeConfirmTitle", { plan: upgradePlan?.name ?? "" })}
        message={
          upgradePlan?.price === 0
            ? t("settingsExtra.upgradeConfirmMessageFree")
            : t("settingsExtra.upgradeConfirmMessagePaid", {
                plan: upgradePlan?.name ?? "",
                price: upgradePlan?.price ?? 0,
                currency,
              })
        }
        confirmLabel={
          upgradingPlan
            ? t("settingsExtra.openingCheckout")
            : upgradePlan?.price === 0
              ? t("settingsExtra.upgradeConfirmLabelFree")
              : t("settingsExtra.upgradeConfirmLabel")
        }
        onConfirm={() => upgradeConfirm && handleChangePlan(upgradeConfirm)}
        onCancel={() => !upgradingPlan && setUpgradeConfirm(null)}
      />
    </div>
  );
}
