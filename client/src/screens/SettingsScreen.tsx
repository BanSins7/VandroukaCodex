"use client";

import { useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { Check, Moon, Sun, Monitor, LogOut, Lock, Eye, EyeOff, Sparkles } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { Button, Switch, ConfirmDialog } from "../components/ui";
import { LanguageSwitcher } from "../components/LanguageSwitcher";
import { ONBOARDING_DONE_KEY } from "../components/OnboardingTour";
import { DEFAULT_LOCALE, getLocaleFromPath, withLocale } from "../i18n/locales";
import { useAuthStore } from "../store/authStore";
import { ACCENT_OPTIONS, useTheme, type AccentPreference } from "../contexts/ThemeContext";
import { showToast } from "../lib/toast";
import { useTranslation } from "react-i18next";
import { api, ApiError } from "../lib/apiClient";
import { cn } from "../lib/utils";
import styles from "./SettingsScreen.module.scss";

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
    if (!current) errs.current = t("settings.enterCurrentPassword");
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

// ── Main component ────────────────────────────────────────────────────────────

export function SettingsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const pathname = usePathname();
  const locale = getLocaleFromPath(pathname ?? "/") ?? DEFAULT_LOCALE;
  const { user, logout, updateProfile, isGuest } = useAuthStore();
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

  const [logoutConfirm, setLogoutConfirm] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);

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

  const handleDeleteAccount = async () => {
    setDeletingAccount(true);
    try {
      await api.delete("/auth/me");
      logout();
      router.push(withLocale("/", locale));
    } catch (err) {
      showToast.error(err instanceof ApiError ? err.message : t("settings.failedDelete"));
    } finally {
      setDeletingAccount(false);
      setDeleteConfirm(false);
    }
  };

  return (
    <div className={styles.screen}>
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
              <span className={styles.emailNote}>{t("settings.emailChangeNote")}</span>
            </div>
          </div>

          {/* Password */}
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
              <h3>{t("settings.colorTitle")}</h3>
              <p>{t("settings.colorDesc")}</p>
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
        title={t("settings.confirmLogoutTitle")}
        message={t("settings.confirmLogoutMessage")}
        confirmLabel={t("settings.confirmLogout")}
        cancelLabel={t("settings.cancel")}
        onConfirm={handleLogout}
        onCancel={() => setLogoutConfirm(false)}
      />

      <ConfirmDialog
        isOpen={deleteConfirm}
        title={t("settings.confirmDeleteTitle")}
        message={t("settings.confirmDeleteMessage")}
        confirmLabel={deletingAccount ? t("settings.deleting") : t("settings.deleteForever")}
        cancelLabel={t("settings.cancel")}
        danger
        onConfirm={handleDeleteAccount}
        onCancel={() => !deletingAccount && setDeleteConfirm(false)}
      />
    </div>
  );
}
