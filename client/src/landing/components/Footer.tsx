"use client";

import { useTranslation } from "react-i18next";
import { useCmsSiteContent } from "@/contexts/CmsSiteContentContext";
import { cmsLinksForZone, cmsMediaForSlot, isExternalCmsHref } from "@/lib/cmsSiteContent";
import { platformPageUrl } from "../lib/platformUrl";

const WEBPAY_BANK_LOGOS = {
  mtbank: "https://webpay.by/upload/landing/a88/l6rgz6m2bd9nki91l1zw61x6gv5y9n35/mtbank_icon_400_1_1x.png",
  sber: "https://webpay.by/upload/landing/073/0xdl0dv0vrv98481viedb692n8cvz28a/sber_1x.png",
} as const;

function webpayLogoProfile(): "other" | keyof typeof WEBPAY_BANK_LOGOS {
  const raw = String(process.env.NEXT_PUBLIC_WEBPAY_LOGO_PROFILE || "other").trim().toLowerCase();
  return raw === "mtbank" || raw === "sber" ? raw : "other";
}

function legalNameAsIp(value?: string | null) {
  if (!value) return "";
  return value.replace(/^\s*самозанятый\s+/iu, "ИП ");
}

export default function Footer() {
  const { t, i18n } = useTranslation();
  const { settings, links, media } = useCmsSiteContent();
  const cmsLegalLinks = cmsLinksForZone(links, "landing-legal").filter((item) => !item.href.includes("payment-info"));
  const legalLinks = cmsLegalLinks.length ? cmsLegalLinks : [
    { id: "privacy", label: t("footer.privacy"), href: "/privacy", external: false, position: 0, zone: "landing-legal" as const },
    { id: "terms", label: t("footer.terms"), href: "/terms", external: false, position: 1, zone: "landing-legal" as const },
    { id: "cooperation", label: t("footer.cooperation"), href: "/cooperation", external: false, position: 2, zone: "landing-legal" as const },
  ];
  const companyName = legalNameAsIp(settings.companyLegalName);
  const profile = webpayLogoProfile();
  const webpayLogoUrl = cmsMediaForSlot(media, "payment.webpay-logo", "/payments/webpay.webp");
  const paymentSchemesUrl = cmsMediaForSlot(media, "payment.schemes", "/payments/payment-schemes-no-erip.webp");

  return (
    <footer className="relative z-10 mt-auto w-full overflow-hidden bg-white pb-8 pt-16 text-black md:pb-12 md:pt-24">
      <div className="mx-auto w-full max-w-[1440px] px-6 lg:px-20">
        <div className="beltrip-footer-legal-links mx-auto flex w-fit max-w-full flex-nowrap items-center justify-center overflow-x-auto whitespace-nowrap px-2 text-center font-mono text-[10px] uppercase tracking-widest text-gray-500 md:text-xs">
          {legalLinks.map((item) => {
            const external = item.external || isExternalCmsHref(item.href);
            const href = external ? item.href : platformPageUrl(item.href, i18n.language);
            return <a key={item.id} href={href} target={external ? "_blank" : undefined} rel={external ? "noopener noreferrer" : undefined} className="shrink-0 px-2 transition-colors hover:text-black">{item.label}</a>;
          })}
        </div>

        <div className="mx-auto mt-12 w-fit max-w-full overflow-x-auto whitespace-nowrap px-2 pb-1 text-center text-xs text-gray-600 sm:text-sm">
          {companyName && <strong className="font-semibold text-black">{companyName}</strong>}
          {companyName && settings.unp && <span aria-hidden="true">{"\u00A0".repeat(8)}</span>}
          {settings.unp && <span>{t("contacts.unp")} {settings.unp}</span>}
          {settings.unp && settings.phone && <span aria-hidden="true">{"\u00A0".repeat(8)}</span>}
          {settings.phone && <a className="transition-colors hover:text-black" href={`tel:${settings.phone.replace(/\s+/g, "")}`}>{settings.phone}</a>}
          {settings.phone && (settings.legalAddress || settings.address) && <span aria-hidden="true">{"\u00A0".repeat(8)}</span>}
          {(settings.legalAddress || settings.address) && <span>{settings.legalAddress || settings.address}</span>}
          {(settings.legalAddress || settings.address) && settings.hours && <span aria-hidden="true">{"\u00A0".repeat(8)}</span>}
          {settings.hours && <span>{settings.hours}</span>}
        </div>
      </div>

      <div className="mx-auto mt-12 w-[calc(100%-3rem)] max-w-[1440px] border-t border-black pt-8">
        <a href={platformPageUrl("/payment-info", i18n.language)} className="mx-auto flex w-full max-w-[1250px] flex-col items-center justify-center gap-5" aria-label={t("paymentInfo.footerLink")}>
          <img src={webpayLogoUrl} alt="WEBPAY" className="h-8 w-auto object-contain md:h-9" />
          <div className="flex w-full flex-wrap items-center justify-center gap-4">
            <img src={paymentSchemesUrl} alt="Visa, Mastercard, Белкарт, Apple Pay, Samsung Pay и PCI DSS" className="h-auto w-full max-w-[1180px] object-contain" />
            {profile !== "other" && <img src={WEBPAY_BANK_LOGOS[profile]} alt={profile === "mtbank" ? "МТБанк" : "Сбер Банк"} className="h-10 w-10 object-contain" />}
          </div>
        </a>
      </div>
    </footer>
  );
}
