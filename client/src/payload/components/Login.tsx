"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { AdminToast, useAdminToast } from "./AdminToast";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { toast, showToast, dismissToast } = useAdminToast();
  function setError(message: string) { if (message) showToast(message); }
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetch("/api/admin-users/me", { credentials: "include" })
      .then((response) => response.json())
      .then((data) => {
        if (data?.user) window.location.replace("/admin");
      })
      .catch(() => undefined);
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin-users/login", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(String(data?.errors?.[0]?.message ?? data?.message ?? "Не удалось войти"));
      }
      window.location.assign("/admin");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Не удалось войти");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="vandrouka-login">
      <div className="vandrouka-login-card">
        <img className="vandrouka-login-logo" src="/beltrip-logo.png" alt="BELTRIP" />
        <h1>Панель управления</h1>
        <p>Контент, пользователи, поездки и операции BELTRIP.</p>
        <form onSubmit={submit} aria-label="Вход администратора">
          <label>Email<input type="email" required autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
          <label>Пароль<input type="password" required autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} /></label>
          <AdminToast toast={toast} onClose={dismissToast} />
          <button disabled={loading} type="submit">{loading ? "Входим…" : "Войти"}</button>
        </form>
        <Link href="/admin/forgot">Забыли пароль?</Link>
      </div>
    </main>
  );
}
