"use client";

import { ArrowRight, Globe2, Mail } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { type FormEvent, useState } from "react";
import styles from "./SimpleLoginScreen.module.scss";

type Status = "idle" | "sending" | "sent" | "error";

export function SimpleLoginScreen() {
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [message, setMessage] = useState("");
  const oauthError = searchParams.get("error") === "oauth";

  async function handleEmailSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setStatus("error");
      return;
    }

    setStatus("sending");
    setMessage("");

    try {
      const res = await fetch("/api/auth/email-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Email failed");
      setStatus("sent");
      setMessage(data.message ?? "Confirmation link sent. Check your inbox.");
    } catch {
      setStatus("error");
      setMessage("Email was not sent. Check SMTP env: SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, EMAIL_FROM.");
    }
  }

  return (
    <main className={styles.page}>
      <section className={styles.card} aria-labelledby="login-title">
        <div className={styles.heading}>
          <h1 id="login-title">Serene Voyage</h1>
          <p>Welcome back to your journeys</p>
        </div>

        <form className={styles.form} onSubmit={handleEmailSubmit}>
          <label>
            <span>Email Address</span>
            <div className={styles.inputShell}>
              <Mail size={20} />
              <input
                type="email"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  if (status === "error") setStatus("idle");
                }}
                placeholder="name@example.com"
                autoComplete="email"
              />
            </div>
          </label>

          <button type="submit" className={styles.primaryBtn} disabled={status === "sending"}>
            {status === "sending" ? "Sending..." : "Send confirmation email"}
            <ArrowRight size={20} />
          </button>
        </form>

        {status === "sent" && (
          <p className={styles.notice}>{message}</p>
        )}
        {status === "error" && <p className={styles.noticeError}>{message || "Enter a valid email first."}</p>}
        {oauthError && (
          <p className={styles.noticeError}>
            Google login blocked by OAuth config. Need valid AUTH_GOOGLE_ID, AUTH_GOOGLE_SECRET, AUTH_SECRET, and Google redirect URI for this host.
          </p>
        )}

        <div className={styles.divider}><span />OR<span /></div>

        <button
          type="button"
          className={styles.googleBtn}
          onClick={() => {
            setStatus("error");
            setMessage("Google login is in mock mode for this merge. Use email confirmation link for real access.");
          }}
        >
          <Globe2 size={20} />
          Continue with Google
        </button>
      </section>
    </main>
  );
}
