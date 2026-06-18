"use client";

import { useState } from "react";
import { Mail, MapPin, Clock, MessageSquare } from "lucide-react";
import styles from "./PublicPage.module.scss";

export function ContactsContent() {
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ name: "", email: "", subject: "", message: "" });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Не удалось отправить сообщение");
      setSent(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const contacts = [
    {
      icon: <Mail size={18} />,
      label: "Email",
      value: <a href="mailto:info@vandrouka.by">info@vandrouka.by</a>,
    },
    {
      icon: <MapPin size={18} />,
      label: "Адрес",
      value: "г. Минск, Беларусь",
    },
    {
      icon: <Clock size={18} />,
      label: "Время работы",
      value: "Пн–Пт, 9:00–18:00 (GMT+3)",
    },
    {
      icon: <MessageSquare size={18} />,
      label: "Поддержка",
      value: <a href="mailto:support@vandrouka.by">support@vandrouka.by</a>,
    },
  ];

  return (
    <div className={styles.page}>
      <div className={styles.hero}>
        <div className={styles.heroLabel}>
          <Mail size={13} /> Контакты
        </div>
        <h1 className={styles.heroTitle}>Свяжитесь с нами</h1>
        <p className={styles.heroSubtitle}>
          Есть вопросы, предложения или нужна помощь? Напишите нам — ответим в течение рабочего дня.
        </p>
      </div>

      <div className={styles.contactGrid}>
        {/* Contact info */}
        <div className={styles.contactInfo}>
          {contacts.map((c) => (
            <div key={c.label} className={styles.contactItem}>
              <div className={styles.contactItemIcon}>{c.icon}</div>
              <div className={styles.contactItemBody}>
                <div className={styles.contactItemLabel}>{c.label}</div>
                <div className={styles.contactItemValue}>{c.value}</div>
              </div>
            </div>
          ))}
        </div>

        {/* Form */}
        {sent ? (
          <div className={styles.cta}>
            <h2 className={styles.ctaTitle}>Сообщение отправлено!</h2>
            <p className={styles.ctaText}>
              Мы получили ваше сообщение и ответим в течение рабочего дня.
            </p>
            <button
              type="button"
              className={styles.ctaBtn}
              onClick={() => { setSent(false); setForm({ name: "", email: "", subject: "", message: "" }); }}
            >
              Отправить ещё
            </button>
          </div>
        ) : (
          <form className={styles.form} onSubmit={handleSubmit}>
            <div className={styles.formGroup}>
              <label className={styles.formLabel} htmlFor="contact-name">Имя</label>
              <input
                id="contact-name"
                type="text"
                className={styles.formInput}
                placeholder="Ваше имя"
                value={form.name}
                onChange={(e) => setForm(f => ({ ...f, name: e.target.value }))}
                required
              />
            </div>
            <div className={styles.formGroup}>
              <label className={styles.formLabel} htmlFor="contact-email">Email</label>
              <input
                id="contact-email"
                type="email"
                className={styles.formInput}
                placeholder="your@email.com"
                value={form.email}
                onChange={(e) => setForm(f => ({ ...f, email: e.target.value }))}
                required
              />
            </div>
            <div className={styles.formGroup}>
              <label className={styles.formLabel} htmlFor="contact-subject">Тема</label>
              <input
                id="contact-subject"
                type="text"
                className={styles.formInput}
                placeholder="Тема обращения"
                value={form.subject}
                onChange={(e) => setForm(f => ({ ...f, subject: e.target.value }))}
                required
              />
            </div>
            <div className={styles.formGroup}>
              <label className={styles.formLabel} htmlFor="contact-message">Сообщение</label>
              <textarea
                id="contact-message"
                className={styles.formTextarea}
                placeholder="Опишите ваш вопрос или предложение..."
                value={form.message}
                onChange={(e) => setForm(f => ({ ...f, message: e.target.value }))}
                required
              />
            </div>
            {error && (
              <p className={styles.formError}>{error}</p>
            )}
            <button type="submit" className={styles.formBtn} disabled={submitting}>
              {submitting ? "Отправляем…" : "Отправить сообщение"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
