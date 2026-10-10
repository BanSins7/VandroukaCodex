"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useAuth } from "@payloadcms/ui";
import { AdminToast, useAdminToast } from "./AdminToast";

const ROLE_LABELS: Record<string, string> = {
  superadmin: "Суперадминистратор",
  admin: "Администратор",
  "content-manager": "Менеджер контента",
  moderator: "Модератор",
};

type AdminUserShape = {
  id: string | number;
  email?: string | null;
  name?: string | null;
  role?: string | null;
};

async function jsonOrEmpty(response: Response) {
  return response.json().catch(() => ({} as Record<string, unknown>));
}

function messageFromPayload(data: any, fallback: string) {
  return String(data?.errors?.[0]?.message ?? data?.message ?? fallback);
}

export default function Account() {
  const { user } = useAuth();
  const admin = user as AdminUserShape | null;
  const [name, setName] = useState(admin?.name ?? "");
  const [email, setEmail] = useState(admin?.email ?? "");
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [profileState, setProfileState] = useState<"idle" | "saving" | "saved">("idle");
  const [passwordState, setPasswordState] = useState<"idle" | "saving" | "saved">("idle");
  const { toast, showToast, dismissToast } = useAdminToast();
  function setError(message: string) { if (message) showToast(message); }

  useEffect(() => {
    setName(admin?.name ?? "");
    setEmail(admin?.email ?? "");
  }, [admin?.email, admin?.name]);

  const roleLabel = useMemo(
    () => ROLE_LABELS[String(admin?.role ?? "")] ?? "Администратор",
    [admin?.role],
  );

  if (!admin?.id) {
    return <main className="vandrouka-admin-page"><p>Сессия администратора не найдена. Войдите заново.</p></main>;
  }

  async function saveProfile(event: FormEvent) {
    event.preventDefault();
    const nextName = name.trim();
    const nextEmail = email.trim();
    if (!nextName || !nextEmail) {
      setError("Заполните имя и email.");
      return;
    }
    setError("");
    setProfileState("saving");
    try {
      const response = await fetch(`/api/admin-users/${admin.id}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: nextName, email: nextEmail }),
      });
      const data = await jsonOrEmpty(response);
      if (!response.ok) throw new Error(messageFromPayload(data, "Не удалось сохранить данные аккаунта"));
      setProfileState("saved");
      window.setTimeout(() => window.location.reload(), 450);
    } catch (caught) {
      setProfileState("idle");
      setError(caught instanceof Error ? caught.message : "Не удалось сохранить данные аккаунта");
    }
  }

  async function changePassword(event: FormEvent) {
    event.preventDefault();
    if (password.length < 8) {
      setError("Новый пароль должен содержать минимум 8 символов.");
      return;
    }
    if (password !== passwordConfirm) {
      setError("Пароли не совпадают.");
      return;
    }
    setError("");
    setPasswordState("saving");
    try {
      const response = await fetch(`/api/admin-users/${admin.id}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await jsonOrEmpty(response);
      if (!response.ok) throw new Error(messageFromPayload(data, "Не удалось изменить пароль"));
      setPassword("");
      setPasswordConfirm("");
      setPasswordState("saved");
      window.setTimeout(() => setPasswordState("idle"), 2000);
    } catch (caught) {
      setPasswordState("idle");
      setError(caught instanceof Error ? caught.message : "Не удалось изменить пароль");
    }
  }

  async function logout() {
    setError("");
    try {
      await fetch("/api/admin-users/logout", { method: "POST", credentials: "include" });
    } finally {
      window.location.assign("/admin/login");
    }
  }

  return (
    <main className="vandrouka-admin-page vandrouka-account-page">
      <header className="vandrouka-admin-heading vandrouka-account-heading">
        <div><p className="vandrouka-account-eyebrow">Управление профилем</p><h1>Мой аккаунт</h1><p>Профиль, безопасность и текущая сессия администратора.</p></div>
      </header>
      <section className="vandrouka-account-role-panel" aria-label="Текущая роль">
        <div className="vandrouka-account-role-avatar" aria-hidden="true">{(admin.name || admin.email || "A").trim().slice(0, 1).toUpperCase()}</div>
        <div className="vandrouka-account-role-info">
          <span>Вы вошли как</span><strong>{admin.name || admin.email}</strong><small>{admin.email}</small>
        </div>
        <div className="vandrouka-account-role-current"><span>Текущая роль</span><strong>{roleLabel}</strong></div>
      </section>
      <AdminToast toast={toast} onClose={dismissToast} />
      <div className="vandrouka-account-grid">
        <section className="vandrouka-account-card">
          <div className="vandrouka-account-card-heading"><div><h2>Личные данные</h2><p>Основная информация вашего административного аккаунта.</p></div></div>
          <form onSubmit={saveProfile} className="vandrouka-account-form">
            <label>Имя<input value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" required /></label>
            <label>Email<input value={email} onChange={(event) => setEmail(event.target.value)} type="email" autoComplete="email" required /></label>
            <div className="vandrouka-account-actions"><button type="submit" disabled={profileState === "saving"}>{profileState === "saving" ? "Сохраняем…" : profileState === "saved" ? "Сохранено" : "Сохранить изменения"}</button></div>
          </form>
        </section>
        <section className="vandrouka-account-card">
          <div className="vandrouka-account-card-heading"><div><h2>Безопасность</h2><p>Смена пароля для входа в административную панель.</p></div></div>
          <form onSubmit={changePassword} className="vandrouka-account-form">
            <label>Новый пароль<input value={password} onChange={(event) => setPassword(event.target.value)} type="password" minLength={8} autoComplete="new-password" placeholder="Не менее 8 символов" /></label>
            <label>Повторите новый пароль<input value={passwordConfirm} onChange={(event) => setPasswordConfirm(event.target.value)} type="password" minLength={8} autoComplete="new-password" placeholder="Повторите пароль" /></label>
            <div className="vandrouka-account-actions"><button type="submit" disabled={passwordState === "saving" || !password}>{passwordState === "saving" ? "Меняем…" : passwordState === "saved" ? "Пароль изменён" : "Изменить пароль"}</button></div>
          </form>
        </section>
        <section className="vandrouka-account-card vandrouka-account-session">
          <div className="vandrouka-account-card-heading"><div><h2>Текущая сессия</h2><p>Аккаунт: {admin.email}</p></div></div>
          <button type="button" className="vandrouka-account-logout" onClick={logout}>Выйти из аккаунта</button>
        </section>
      </div>
    </main>
  );
}
