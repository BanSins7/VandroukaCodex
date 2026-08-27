"use client";

import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useCmsSiteContent } from "@/contexts/CmsSiteContentContext";
import { Mail, MapPin, Clock, MessageSquare } from "lucide-react";
import { useCmsPage, hasCmsBody, hasCmsBlocks } from "@/lib/useCmsPage";
import { CmsRichText } from "./CmsRichText";
import { CmsPageBlocks } from "./CmsPageBlocks";
import styles from "./PublicPage.module.scss";

export function ContactsContent() {
  const { t } = useTranslation();
  const { settings } = useCmsSiteContent();
  const cmsPage = useCmsPage("contacts");
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ name: "", email: "", subject: "", message: "" });

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      if (!res.ok) throw new Error(t("contacts.error"));
      setSent(true);
    } catch {
      setError(t("contacts.error"));
    } finally {
      setSubmitting(false);
    }
  };

  const contacts = [
    {
      icon: <Mail size={18} />,
      label: t("contacts.email"),
      value: <a href={`mailto:${settings.infoEmail}`}>{settings.infoEmail}</a>,
    },
    {
      icon: <MapPin size={18} />,
      label: t("contacts.address"),
      value: settings.address || t("contacts.addressValue"),
    },
    {
      icon: <Clock size={18} />,
      label: t("contacts.hours"),
      value: settings.hours || t("contacts.hoursValue"),
    },
    {
      icon: <MessageSquare size={18} />,
      label: t("contacts.support"),
      value: <a href={`mailto:${settings.supportEmail}`}>{settings.supportEmail}</a>,
    },
  ];

  return (
    <div className={styles.page}>
      <div className={styles.hero}>
        <div className={styles.heroLabel}>
          <Mail size={13} /> {t("contacts.label")}
        </div>
        <h1 className={styles.heroTitle}>{cmsPage?.title || t("contacts.title")}</h1>
        <p className={styles.heroSubtitle}>{cmsPage?.subtitle || t("contacts.subtitle")}</p>
      </div>

      {hasCmsBlocks(cmsPage) ? (
        <CmsPageBlocks blocks={cmsPage?.blocks} />
      ) : hasCmsBody(cmsPage) && (
        <div className={styles.prose}>
          <CmsRichText value={cmsPage?.body} />
        </div>
      )}

      <div className={styles.contactGrid}>
        <div className={styles.contactInfo}>
          {contacts.map((item) => (
            <div key={item.label} className={styles.contactItem}>
              <div className={styles.contactItemIcon}>{item.icon}</div>
              <div className={styles.contactItemBody}>
                <div className={styles.contactItemLabel}>{item.label}</div>
                <div className={styles.contactItemValue}>{item.value}</div>
              </div>
            </div>
          ))}
        </div>

        {sent ? (
          <div className={styles.cta}>
            <h2 className={styles.ctaTitle}>{t("contacts.sentTitle")}</h2>
            <p className={styles.ctaText}>{t("contacts.sentText")}</p>
            <button
              type="button"
              className={styles.ctaBtn}
              onClick={() => { setSent(false); setForm({ name: "", email: "", subject: "", message: "" }); }}
            >
              {t("contacts.sendAnother")}
            </button>
          </div>
        ) : (
          <form className={styles.form} onSubmit={handleSubmit}>
            <div className={styles.formGroup}>
              <label className={styles.formLabel} htmlFor="contact-name">{t("contacts.name")}</label>
              <input
                id="contact-name"
                type="text"
                className={styles.formInput}
                placeholder={t("contacts.namePlaceholder")}
                value={form.name}
                onChange={(e) => setForm((current) => ({ ...current, name: e.target.value }))}
                required
              />
            </div>
            <div className={styles.formGroup}>
              <label className={styles.formLabel} htmlFor="contact-email">{t("contacts.email")}</label>
              <input
                id="contact-email"
                type="email"
                className={styles.formInput}
                placeholder={t("contacts.emailPlaceholder")}
                value={form.email}
                onChange={(e) => setForm((current) => ({ ...current, email: e.target.value }))}
                required
              />
            </div>
            <div className={styles.formGroup}>
              <label className={styles.formLabel} htmlFor="contact-subject">{t("contacts.subject")}</label>
              <input
                id="contact-subject"
                type="text"
                className={styles.formInput}
                placeholder={t("contacts.subjectPlaceholder")}
                value={form.subject}
                onChange={(e) => setForm((current) => ({ ...current, subject: e.target.value }))}
                required
              />
            </div>
            <div className={styles.formGroup}>
              <label className={styles.formLabel} htmlFor="contact-message">{t("contacts.message")}</label>
              <textarea
                id="contact-message"
                className={styles.formTextarea}
                placeholder={t("contacts.messagePlaceholder")}
                value={form.message}
                onChange={(e) => setForm((current) => ({ ...current, message: e.target.value }))}
                required
              />
            </div>
            {error && <p className={styles.formError}>{error}</p>}
            <button type="submit" className={styles.formBtn} disabled={submitting}>
              {submitting ? t("contacts.sending") : t("contacts.send")}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
