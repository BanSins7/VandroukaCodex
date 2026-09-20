"use client";

import Link from "next/link";
import { useTranslation } from "react-i18next";
import { useCmsSiteContent } from "@/contexts/CmsSiteContentContext";
import { DEFAULT_CMS_SITE_SETTINGS } from "@/lib/cmsSiteContent";
import { hasCmsBody, hasCmsBlocks, useCmsPage } from "@/lib/useCmsPage";
import { CmsRichText } from "./CmsRichText";
import { CmsPageBlocks } from "./CmsPageBlocks";
import styles from "./PublicPage.module.scss";
import { PaymentMarks } from "@/components/PaymentMarks";

const SECTIONS = ["methods", "order", "activation", "service", "refund", "receipt"] as const;

export function PaymentInfoContent() {
  const { t } = useTranslation();
  const { settings } = useCmsSiteContent();
  const cmsPage = useCmsPage("payment-info");
  const cmsBodyEnabled = hasCmsBody(cmsPage);
  const cmsBlocksEnabled = hasCmsBlocks(cmsPage);

  const sellerName = settings.companyLegalName || DEFAULT_CMS_SITE_SETTINGS.companyLegalName;
  const sellerUnp = settings.unp || DEFAULT_CMS_SITE_SETTINGS.unp;
  const sellerEmail = settings.legalEmail || settings.contactEmail || DEFAULT_CMS_SITE_SETTINGS.legalEmail;
  const sellerPhone = settings.phone || DEFAULT_CMS_SITE_SETTINGS.phone;
  const sellerAddress = settings.legalAddress || settings.address;
  const requisites = [
    [t("paymentInfo.requisiteSeller"), sellerName],
    [t("paymentInfo.requisiteUnp"), sellerUnp],
    [t("paymentInfo.requisiteCountry"), t("paymentInfo.countryValue")],
    [t("paymentInfo.requisiteAddress"), sellerAddress],
    [t("paymentInfo.requisiteRegistration"), settings.registrationInfo],
    [t("paymentInfo.requisitePhone"), sellerPhone],
    [t("paymentInfo.requisiteEmail"), sellerEmail],
    [t("paymentInfo.requisiteHours"), settings.hours],
  ].filter(([, value]) => Boolean(value));

  return (
    <div className={styles.page}>
      <div className={styles.hero}>
        <div className={styles.heroLabel}>{t("paymentInfo.label")}</div>
        <h1 className={styles.heroTitle}>{cmsPage?.title || t("paymentInfo.title")}</h1>
        <p className={styles.heroSubtitle}>{cmsPage?.subtitle || t("paymentInfo.subtitle")}</p>
      </div>

      {cmsBlocksEnabled ? (
        <CmsPageBlocks blocks={cmsPage?.blocks} />
      ) : cmsBodyEnabled ? (
        <div className={styles.prose}>
          <CmsRichText value={cmsPage?.body} />
        </div>
      ) : null}

      <div className={styles.paymentPartnerCard}>
        <PaymentMarks />
        <div>
          <strong>{t("paymentInfo.partnerTitle")}</strong>
          <p>{t("paymentInfo.partnerText")}</p>
        </div>
      </div>

      <div className={styles.prose}>
        {SECTIONS.map((section) => (
          <section className={styles.section} key={section}>
            <h2 className={styles.sectionTitle}>{t(`paymentInfo.${section}Title`)}</h2>
            <p className={styles.sectionText}>{t(`paymentInfo.${section}Text`, { email: sellerEmail })}</p>
          </section>
        ))}

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>{t("paymentInfo.priceTitle")}</h2>
          <p className={styles.sectionText}>{t("paymentInfo.priceText")}</p>
          <div className={styles.priceReference}>
            <strong>33 BYN</strong>
            <span>{t("paymentInfo.nonresidentReference")}: 1000 RUB · 10 EUR · 13 USD</span>
          </div>
        </section>

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>{t("paymentInfo.requisitesTitle")}</h2>
          <div className={styles.requisitesGrid}>
            {requisites.map(([label, value]) => (
              <div className={styles.requisiteRow} key={label}>
                <span>{label}</span>
                <strong>{value}</strong>
              </div>
            ))}
          </div>
          <p className={styles.sectionText}>
            {t("paymentInfo.requisitesHint")} <Link href="/contacts">{t("paymentInfo.contactsLink")}</Link>.
          </p>
        </section>

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>{t("paymentInfo.sampleTitle")}</h2>
          <p className={styles.sectionText}>{t("paymentInfo.sampleIntro")}</p>
          <div className={styles.sampleReceipt} aria-label={t("paymentInfo.sampleTitle")}>
            <div className={styles.sampleReceiptHeader}>
              <img src="/beltrip-logo.webp" alt="BELTRIP" />
              <span>{t("paymentInfo.sampleBadge")}</span>
            </div>
            <dl>
              <div><dt>{t("paymentInfo.sampleSeller")}</dt><dd>{sellerName}</dd></div>
              <div><dt>{t("paymentInfo.sampleUnp")}</dt><dd>{sellerUnp}</dd></div>
              <div><dt>{t("paymentInfo.sampleOrder")}</dt><dd>BT-EXAMPLE-0001</dd></div>
              <div><dt>{t("paymentInfo.sampleService")}</dt><dd>{t("paymentInfo.sampleServiceValue")}</dd></div>
              <div><dt>{t("paymentInfo.sampleAmount")}</dt><dd>33.00 BYN</dd></div>
              <div><dt>{t("paymentInfo.sampleMethod")}</dt><dd>WebPay · {t("paymentInfo.sampleCard")}</dd></div>
              <div><dt>{t("paymentInfo.sampleStatus")}</dt><dd>{t("paymentInfo.samplePaid")}</dd></div>
            </dl>
            <p>{t("paymentInfo.sampleDisclaimer")}</p>
          </div>
        </section>
      </div>
    </div>
  );
}
