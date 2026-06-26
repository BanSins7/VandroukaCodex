"use client";

import { useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { Check, Moon, Sun, Monitor, LogOut, Lock, AlertTriangle, Eye, EyeOff, Sparkles } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { Button, Switch, Badge, Avatar } from "../components/ui";
import { LanguageSwitcher } from "../components/LanguageSwitcher";
import { ONBOARDING_DONE_KEY } from "../components/OnboardingTour";
import { DEFAULT_LOCALE, getLocaleFromPath, withLocale } from "../i18n/locales";
import { useAuthStore } from "../store/authStore";
import { useSubscriptionStore } from "../store/subscriptionStore";
import { ACCENT_OPTIONS, useTheme, type AccentPreference } from "../contexts/ThemeContext";
import { showToast } from "../lib/toast";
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

function ConfirmDialog({ isOpen, title, message, confirmLabel = "Подтвердить", danger, onConfirm, onCancel }: ConfirmDialogProps) {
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
                Отмена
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
    if (!current) errs.current = "Введите текущий пароль";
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

// ── Main component ────────────────────────────────────────────────────────────

export function SettingsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const pathname = usePathname();
  const locale = getLocaleFromPath(pathname ?? "/") ?? DEFAULT_LOCALE;
  const { user, logout, updateProfile, isGuest } = useAuthStore();
  const { tier, setTier } = useSubscriptionStore();
  const { preference, accent, setPreference, setAccent } = useTheme();

  const handleStartTour = () => {
    try { localStorage.removeItem(ONBOARDING_DONE_KEY); } catch { /* noop */ }
    router.push(withLocale("/dashboard/chat", locale));
  };

  const [editingName, setEditingName] = useState(false);
  const [newName, setNewName] = useState(user?.name ?? "");
  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [emailNotifications, setEmailNotifications] = useState(true);
  const [pushNotifications, setPushNotifications] = useState(false);
  const [autoSave, setAutoSave] = useState(true);

  const [currency, setCurrency] = useState<Currency>(
    () => (typeof window !== "undefined" ? (localStorage.getItem("payment-currency") as Currency) ?? "EUR" : "EUR")
  );

  const handleCurrencyChange = (c: Currency) => {
    setCurrency(c);
    try { localStorage.setItem("payment-currency", c); } catch { /* noop */ }
  };

  // Confirm dialogs
  const [logoutConfirm, setLogoutConfirm] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [upgradeConfirm, setUpgradeConfirm] = useState<string | null>(null);

  const handleSaveName = () => {
    if (newName.trim()) {
      updateProfile({ name: newName });
      setEditingName(false);
      showToast.success(t("settingsExtra.nameUpdated"));
    }
  };

  const handleLogout = () => {
    logout();
    showToast.success(t("auth.logout"));
  };

  const [deletingAccount, setDeletingAccount] = useState(false);
  const [upgradingPlan, setUpgradingPlan] = useState(false);

  const handleDeleteAccount = async () => {
    setDeletingAccount(true);
    try {
      await api.delete("/auth/me");
      logout();
      router.push(withLocale("/", locale));
    } catch (err) {
      showToast.error(err instanceof ApiError ? err.message : "Не удалось удалить аккаунт");
    } finally {
      setDeletingAccount(false);
      setDeleteConfirm(false);
    }
  };

  const handleChangePlan = async (planId: string) => {
    const plan = plans.find((p) => p.id === planId);
    if (!plan || plan.price === 0) {
      setTier(planId as any);
      showToast.success(`Тариф изменён на ${plan?.name ?? planId}`);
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
      showToast.error(err instanceof ApiError ? err.message : "Не удалось открыть платёжный шлюз");
      setUpgradeConfirm(null);
    } finally {
      setUpgradingPlan(false);
    }
  };

  const plans = [
    {
      id: "FREE",
      name: "Free",
      price: 0,
      features: [t("plans.basicAI"), t("plans.up5points"), t("plans.pdfExport")],
    },
    {
      id: "PAID",
      name: "Basic",
      price: 5,
      features: [t("plans.advancedAI"), t("plans.up15points"), t("plans.groupPlanning"), t("plans.prioritySupport")],
      featured: true,
    },
    {
      id: "ESCORT",
      name: "Pro",
      price: 12,
      features: [t("plans.unlimitedRoutes"), t("plans.personalRecs"), t("plans.calendarIntegration"), t("plans.vipSupport")],
    },
  ];

  const upgradePlan = plans.find(p => p.id === upgradeConfirm);

  return (
    <div className={styles.screen}>
      {/* Profile header */}
      <div className={styles.profileHeader}>
        <Avatar src={user?.avatar} name={user?.name ?? "?"} size="xl" className={styles.profileAvatar} />
        <div className={styles.profileInfo}>
          <h2 className={styles.profileName}>{user?.name ?? t("common.guest", "Гость")}</h2>
          <p className={styles.profileEmail}>{user?.email ?? "—"}</p>
          <Badge tone={tier === "FREE" ? "neutral" : "brand"} size="sm">
            {tier === "FREE" ? "Free" : tier === "PAID" ? "Basic" : "Pro"}
          </Badge>
        </div>
      </div>

      {/* Account */}
      <section className={styles.section}>
        <h2>{t("settings.account")}</h2>
        <p>{t("settings.account_desc")}</p>
        <div className={styles.card}>
          {/* Name */}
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
                  <Button size="sm" onClick={handleSaveName}>{t("settings.save")}</Button>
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
              <span className={styles.emailNote}>Для смены email — поддержка</span>
            </div>
          </div>

          {/* Password */}
          <div className={styles.settingRow}>
            <div className={styles.settingInfo}>
              <h3>Пароль</h3>
              <p>Измените пароль для входа в аккаунт</p>
            </div>
            <div className={styles.settingControl}>
              <Button
                size="sm"
                variant="outline"
                leftIcon={<Lock size={14} />}
                onClick={() => setShowPasswordForm(v => !v)}
              >
                {showPasswordForm ? "Отмена" : "Изменить"}
              </Button>
            </div>
          </div>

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

          {/* Language */}
          <div className={styles.settingRow}>
            <div className={styles.settingInfo}>
              <h3>{t("settings.language")}</h3>
              <p>{t("settings.chooseLanguage")}</p>
            </div>
            <div className={styles.settingControl}>
              <LanguageSwitcher />
            </div>
          </div>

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
        </div>
      </section>

      {/* Preferences */}
      <section className={styles.section}>
        <h2>{t("settings.preferences")}</h2>
        <p>{t("settings.preferences_desc")}</p>
        <div className={styles.card}>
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
              <h3>Основной цвет</h3>
              <p>Акцент для кнопок, ссылок, статусов и активных элементов</p>
            </div>
            <div className={styles.settingControl}>
              <div className={styles.accentGrid}>
                {(Object.keys(ACCENT_OPTIONS) as AccentPreference[]).map((key) => {
                  const option = ACCENT_OPTIONS[key];
                  return (
                    <button
                      key={key}
                      type="button"
                      className={cn(styles.accentButton, accent === key && styles.accentActive)}
                      onClick={() => setAccent(key)}
                      title={option.label}
                      aria-label={option.label}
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
              <Switch checked={emailNotifications} onChange={(v) => { setEmailNotifications(v); showToast.success(v ? t("notifications.enable") : t("notifications.disable")); }} />
            </div>
          </div>

          <div className={styles.settingRow}>
            <div className={styles.settingInfo}>
              <h3>{t("settings.pushNotifications")}</h3>
              <p>{t("settings.pushNotifications_desc")}</p>
            </div>
            <div className={styles.settingControl}>
              <Switch checked={pushNotifications} onChange={(v) => { setPushNotifications(v); showToast.success(v ? t("notifications.enable") : t("notifications.disable")); }} />
            </div>
          </div>

          <div className={styles.settingRow}>
            <div className={styles.settingInfo}>
              <h3>{t("settings.autoSave")}</h3>
              <p>{t("settings.autoSave_desc")}</p>
            </div>
            <div className={styles.settingControl}>
              <Switch checked={autoSave} onChange={(v) => { setAutoSave(v); showToast.success(t("settings.autoSave") + (v ? " включено" : " отключено")); }} />
            </div>
          </div>

          <div className={styles.settingRow}>
            <div className={styles.settingInfo}>
              <h3>{t("settings.tour", "Тур по интерфейсу")}</h3>
              <p>{t("settings.tour_desc", "Покажет основные элементы и научит создавать маршрут")}</p>
            </div>
            <div className={styles.settingControl}>
              <Button
                size="sm"
                variant="outline"
                leftIcon={<Sparkles size={14} />}
                onClick={handleStartTour}
              >
                {t("settings.tourStart", "Запустить")}
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* Subscription */}
      <section className={styles.section}>
        <h2>{t("settings.subscription")}</h2>
        <p>{t("settings.subscription_desc")}</p>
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

        {/* Currency selector */}
        <div className={styles.card}>
          <div className={styles.settingRow}>
            <div className={styles.settingInfo}>
              <h3>Валюта оплаты</h3>
              <p>Выберите валюту для оплаты подписки через bePaid</p>
            </div>
            <div className={styles.settingControl}>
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
        </div>
      </section>

      {/* Danger Zone — недоступен гостю (удалять нечего). */}
      {!isGuest && (
        <section className={styles.section}>
          <h2>{t("settings.dangerZone")}</h2>
          <p>{t("settings.dangerZone_desc")}</p>
          <div className={styles.card}>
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
          </div>
        </section>
      )}

      {/* Confirm dialogs */}
      <ConfirmDialog
        isOpen={logoutConfirm}
        title="Выйти из аккаунта?"
        message="Вы будете перенаправлены на страницу входа. Данные сохранятся."
        confirmLabel="Выйти"
        onConfirm={handleLogout}
        onCancel={() => setLogoutConfirm(false)}
      />

      <ConfirmDialog
        isOpen={deleteConfirm}
        title="Удалить аккаунт?"
        message="Все ваши данные будут безвозвратно удалены. Это действие нельзя отменить."
        confirmLabel={deletingAccount ? "Удаление…" : "Удалить навсегда"}
        danger
        onConfirm={handleDeleteAccount}
        onCancel={() => !deletingAccount && setDeleteConfirm(false)}
      />

      <ConfirmDialog
        isOpen={!!upgradeConfirm}
        title={`Перейти на ${upgradePlan?.name ?? ""}?`}
        message={
          upgradePlan?.price === 0
            ? "Вы перейдёте на бесплатный план. Некоторые функции станут недоступны."
            : `Тариф ${upgradePlan?.name} — ${upgradePlan?.price} ${currency}/мес. Вы будете перенаправлены на страницу оплаты bePaid.`
        }
        confirmLabel={upgradingPlan ? "Открываем…" : (upgradePlan?.price === 0 ? "Перейти" : "Активировать")}
        onConfirm={() => upgradeConfirm && handleChangePlan(upgradeConfirm)}
        onCancel={() => !upgradingPlan && setUpgradeConfirm(null)}
      />
    </div>
  );
}
