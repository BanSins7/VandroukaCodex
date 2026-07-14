"use client";

import { FormEvent, useState } from "react";

export default function Security() {
  const [setup, setSetup] = useState<{ qrDataUrl: string; secret: string } | null>(null);
  const [token, setToken] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function request(path: string, init?: RequestInit) {
    const response = await fetch(path, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error ?? "Ошибка настройки безопасности");
    return data;
  }

  async function begin() {
    setError(""); setMessage("");
    try { setSetup(await request("/api/admin/2fa/setup", { method: "POST" })); } catch (caught) { setError(caught instanceof Error ? caught.message : "Ошибка"); }
  }
  async function verify(event: FormEvent) {
    event.preventDefault(); setError("");
    try { await request("/api/admin/2fa/verify", { method: "POST", body: JSON.stringify({ token }) }); setMessage("2FA включена. При следующем входе потребуется код."); setSetup(null); setToken(""); } catch (caught) { setError(caught instanceof Error ? caught.message : "Ошибка"); }
  }
  async function disable() {
    setError("");
    try { await request("/api/admin/2fa/disable", { method: "POST" }); setMessage("2FA отключена."); setSetup(null); } catch (caught) { setError(caught instanceof Error ? caught.message : "Ошибка"); }
  }

  return <main className="vandrouka-admin-page"><header className="vandrouka-admin-heading"><div><h1>Безопасность</h1><p>Настройка второго фактора для текущего аккаунта администратора.</p></div></header>
    <section className="vandrouka-security-card"><h2>Двухфакторная аутентификация</h2><p>Используйте Google Authenticator, 1Password, Authy или другое TOTP-приложение.</p>
      <div className="vandrouka-admin-links"><button onClick={begin}>Настроить 2FA</button><button className="is-danger" onClick={disable}>Отключить 2FA</button></div>
      {setup && <form onSubmit={verify} className="vandrouka-2fa-form"><img src={setup.qrDataUrl} alt="QR-код для настройки 2FA" /><code>{setup.secret}</code><label>Код из приложения<input value={token} inputMode="numeric" pattern="[0-9]{6}" maxLength={6} onChange={(event) => setToken(event.target.value.replace(/\D/g, ""))} /></label><button type="submit" disabled={token.length !== 6}>Подтвердить</button></form>}
      {message && <p className="vandrouka-success">{message}</p>}{error && <div className="vandrouka-admin-error">{error}</div>}
    </section></main>;
}
