"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [totpToken, setTotpToken] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetch("/api/admin-users/me", { credentials: "include" }).then((response) => response.json()).then((data) => {
      if (data?.user) window.location.replace("/admin");
    }).catch(() => undefined);
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin-users/login", {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password, ...(totpToken.trim() ? { totpToken: totpToken.trim() } : {}) }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        const message = String(data?.errors?.[0]?.message ?? data?.message ?? "Не удалось войти");
        if (message.includes("TOTP_REQUIRED")) throw new Error("Введите шестизначный код 2FA");
        if (message.includes("TOTP_INVALID")) throw new Error("Неверный код 2FA");
        throw new Error(message);
      }
      window.location.assign("/admin");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Не удалось войти");
    } finally {
      setLoading(false);
    }
  }

  return <main className="vandrouka-login"><div className="vandrouka-login-card"><div className="vandrouka-login-brand">V</div><h1>Vandrouka Admin</h1><p>Единая панель данных, контента и аналитики</p>
    <form onSubmit={submit}><label>Email<input type="email" required autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
      <label>Пароль<input type="password" required autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} /></label>
      <label>Код 2FA <small>если включён</small><input inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" value={totpToken} onChange={(event) => setTotpToken(event.target.value.replace(/\D/g, ""))} /></label>
      {error && <div className="vandrouka-admin-error">{error}</div>}<button disabled={loading} type="submit">{loading ? "Входим…" : "Войти"}</button>
    </form><Link href="/admin/forgot">Забыли пароль?</Link></div></main>;
}
