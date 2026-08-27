"use client";

import { useState, type FormEvent } from "react";
import { Building2, CalendarDays, CheckCircle2, Handshake, Upload } from "lucide-react";
import { useTranslation } from "react-i18next";
import { hasCmsBody, hasCmsBlocks, useCmsPage } from "@/lib/useCmsPage";
import { CmsRichText } from "./CmsRichText";
import { CmsPageBlocks } from "./CmsPageBlocks";

import styles from "./CooperationContent.module.scss";

type Tab = "catalog" | "event";

const emptyCatalog = {
  objectName: "",
  category: "lodging",
  address: "",
  contactName: "",
  phone: "",
  email: "",
  description: "",
};

const emptyEvent = {
  eventName: "",
  eventDateTime: "",
  venue: "",
  category: "",
  participationCost: "",
  contactName: "",
  email: "",
  description: "",
  officialUrl: "",
};

export function CooperationContent() {
  const { t } = useTranslation();
  const cmsPage = useCmsPage("cooperation");
  const [tab, setTab] = useState<Tab>("catalog");
  const [catalog, setCatalog] = useState(emptyCatalog);
  const [event, setEvent] = useState(emptyEvent);
  const [photo, setPhoto] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState<Tab | null>(null);
  const [error, setError] = useState("");

  async function submit(formData: FormData, type: Tab) {
    setSubmitting(true);
    setError("");
    try {
      const response = await fetch("/api/partner-requests", { method: "POST", body: formData });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || t("cooperation.error"));
      setSent(type);
      if (type === "catalog") {
        setCatalog(emptyCatalog);
        setPhoto(null);
      } else {
        setEvent(emptyEvent);
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t("cooperation.error"));
    } finally {
      setSubmitting(false);
    }
  }

  function submitCatalog(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData();
    data.set("requestType", "catalog");
    Object.entries(catalog).forEach(([key, value]) => data.set(key, String(value)));
    if (photo) data.set("photo", photo);
    void submit(data, "catalog");
  }

  function submitEvent(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData();
    data.set("requestType", "event");
    Object.entries(event).forEach(([key, value]) => data.set(key, String(value)));
    void submit(data, "event");
  }

  return (
    <div className={styles.page}>
      <header className={styles.hero}>
        <div className={styles.badge}><Handshake size={15} /> {t("cooperation.label")}</div>
        <h1>{cmsPage?.title || t("cooperation.title")}</h1>
        <p>{cmsPage?.subtitle || t("cooperation.subtitle")}</p>
      </header>

      {hasCmsBlocks(cmsPage) ? (
        <CmsPageBlocks blocks={cmsPage?.blocks} />
      ) : hasCmsBody(cmsPage) && (
        <div className={styles.cmsBody}>
          <CmsRichText value={cmsPage?.body} />
        </div>
      )}

      <div className={styles.tabs} role="tablist" aria-label={t("cooperation.title")}>
        <button type="button" className={tab === "catalog" ? styles.activeTab : ""} onClick={() => { setTab("catalog"); setSent(null); setError(""); }}>
          <Building2 size={18} /> {t("cooperation.catalogTab")}
        </button>
        <button type="button" className={tab === "event" ? styles.activeTab : ""} onClick={() => { setTab("event"); setSent(null); setError(""); }}>
          <CalendarDays size={18} /> {t("cooperation.eventTab")}
        </button>
      </div>

      {sent === tab ? (
        <section className={styles.success}>
          <CheckCircle2 size={42} />
          <h2>{t("cooperation.successTitle")}</h2>
          <p>{t("cooperation.successText")}</p>
          <button type="button" onClick={() => setSent(null)}>{t("cooperation.sendAnother")}</button>
        </section>
      ) : tab === "catalog" ? (
        <form className={styles.form} onSubmit={submitCatalog}>
          <div className={styles.formIntro}><h2>{t("cooperation.catalogTitle")}</h2><p>{t("cooperation.catalogHint")}</p></div>
          <Field label={t("cooperation.objectName")}><input required value={catalog.objectName} onChange={(e) => setCatalog({ ...catalog, objectName: e.target.value })} /></Field>
          <Field label={t("cooperation.objectCategory")}>
            <select required value={catalog.category} onChange={(e) => setCatalog({ ...catalog, category: e.target.value })}>
              <option value="lodging">{t("cooperation.categoryLodging")}</option>
              <option value="food">{t("cooperation.categoryFood")}</option>
            </select>
          </Field>
          <Field label={t("cooperation.address")} wide><input required value={catalog.address} onChange={(e) => setCatalog({ ...catalog, address: e.target.value })} /></Field>
          <Field label={t("cooperation.contactName")}><input required value={catalog.contactName} onChange={(e) => setCatalog({ ...catalog, contactName: e.target.value })} /></Field>
          <Field label={t("cooperation.phone")}><input required type="tel" value={catalog.phone} onChange={(e) => setCatalog({ ...catalog, phone: e.target.value })} /></Field>
          <Field label={t("cooperation.email")}><input required type="email" value={catalog.email} onChange={(e) => setCatalog({ ...catalog, email: e.target.value })} /></Field>
          <Field label={t("cooperation.description")} wide><textarea required rows={5} value={catalog.description} onChange={(e) => setCatalog({ ...catalog, description: e.target.value })} /></Field>
          <Field label={t("cooperation.photo")} wide>
            <label className={styles.fileInput}><Upload size={18} /><span>{photo?.name || t("cooperation.photoChoose")}</span><input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} /></label>
            <small>{t("cooperation.photoHint")}</small>
          </Field>
          {error && <p className={styles.error}>{error}</p>}
          <button className={styles.submit} type="submit" disabled={submitting}>{submitting ? t("cooperation.sending") : t("cooperation.submit")}</button>
        </form>
      ) : (
        <form className={styles.form} onSubmit={submitEvent}>
          <div className={styles.formIntro}><h2>{t("cooperation.eventTitle")}</h2><p>{t("cooperation.eventHint")}</p></div>
          <Field label={t("cooperation.eventName")}><input required value={event.eventName} onChange={(e) => setEvent({ ...event, eventName: e.target.value })} /></Field>
          <Field label={t("cooperation.eventDateTime")}><input required type="datetime-local" value={event.eventDateTime} onChange={(e) => setEvent({ ...event, eventDateTime: e.target.value })} /></Field>
          <Field label={t("cooperation.venue")} wide><input required value={event.venue} onChange={(e) => setEvent({ ...event, venue: e.target.value })} /></Field>
          <Field label={t("cooperation.eventCategory")}><input required value={event.category} onChange={(e) => setEvent({ ...event, category: e.target.value })} /></Field>
          <Field label={t("cooperation.participationCost")}><input value={event.participationCost} onChange={(e) => setEvent({ ...event, participationCost: e.target.value })} placeholder={t("cooperation.costPlaceholder")} /></Field>
          <Field label={t("cooperation.contactName")}><input required value={event.contactName} onChange={(e) => setEvent({ ...event, contactName: e.target.value })} /></Field>
          <Field label={t("cooperation.email")}><input required type="email" value={event.email} onChange={(e) => setEvent({ ...event, email: e.target.value })} /></Field>
          <Field label={t("cooperation.description")} wide><textarea required rows={5} value={event.description} onChange={(e) => setEvent({ ...event, description: e.target.value })} /></Field>
          <Field label={t("cooperation.officialUrl")} wide><input type="url" value={event.officialUrl} onChange={(e) => setEvent({ ...event, officialUrl: e.target.value })} placeholder="https://" /></Field>
          {error && <p className={styles.error}>{error}</p>}
          <button className={styles.submit} type="submit" disabled={submitting}>{submitting ? t("cooperation.sending") : t("cooperation.submit")}</button>
        </form>
      )}
    </div>
  );
}

function Field({ label, wide = false, children }: { label: string; wide?: boolean; children: React.ReactNode }) {
  return <label className={`${styles.field} ${wide ? styles.wide : ""}`}><span>{label}</span>{children}</label>;
}
