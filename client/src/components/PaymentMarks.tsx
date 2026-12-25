"use client";

import { useTranslation } from "react-i18next";
import styles from "./PaymentMarks.module.scss";

const WEBPAY_BANKS = {
  mtbank: "https://webpay.by/upload/landing/a88/l6rgz6m2bd9nki91l1zw61x6gv5y9n35/mtbank_icon_400_1_1x.png",
  sber: "https://webpay.by/upload/landing/073/0xdl0dv0vrv98481viedb692n8cvz28a/sber_1x.png",
  erip: "https://webpay.by/upload/landing/fb9/2ym7k3dc7ro44r3e5vjqjqgbl05ze904/erip_1x.png",
} as const;

type WebPayLogoProfile = "other" | keyof typeof WEBPAY_BANKS;

function profile(): WebPayLogoProfile {
  const raw = (process.env.NEXT_PUBLIC_WEBPAY_LOGO_PROFILE || "other").trim().toLowerCase();
  return raw === "mtbank" || raw === "sber" || raw === "erip" ? raw : "other";
}

export function PaymentMarks({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation();
  const selected = profile();
  const bankLogo = selected === "other" ? null : WEBPAY_BANKS[selected];

  return (
    <div className={compact ? styles.compact : styles.wrap} aria-label={t("paymentInfo.supportedMethods")}>
      <img
        src="/payments/webpay.webp"
        alt="WEBPAY"
        className={styles.webpay}
        loading="lazy"
      />
      {selected === "erip" ? (
        <img src={WEBPAY_BANKS.erip} alt="ЕРИП" className={styles.bank} loading="lazy" />
      ) : (
        <>
          <img
            src="/payments/payment-schemes-approved.webp"
            alt="Visa, Visa Secure, Mastercard SecureCode, Белкарт и Белкарт Интернет Пароль"
            className={styles.schemes}
            loading="lazy"
          />
          {bankLogo && (
            <img
              src={bankLogo}
              alt={selected === "mtbank" ? "МТБанк" : "Сбер Банк"}
              className={styles.bank}
              loading="lazy"
            />
          )}
        </>
      )}
    </div>
  );
}
