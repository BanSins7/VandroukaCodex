"use client";

import { useTranslation } from "react-i18next";
import { useCmsSiteContent } from "@/contexts/CmsSiteContentContext";
import { cmsLinksForZone, isExternalCmsHref } from "@/lib/cmsSiteContent";
import { platformPageUrl } from "../lib/platformUrl";

export default function Footer() {
  const { t, i18n } = useTranslation();
  const { settings, links } = useCmsSiteContent();
  const cmsLegalLinks = cmsLinksForZone(links, "landing-legal");
  const legalLinks = cmsLegalLinks.length
    ? cmsLegalLinks
    : [
        { id: "privacy", label: t("footer.privacy"), href: "/privacy", external: false, position: 0, zone: "landing-legal" as const },
        { id: "terms", label: t("footer.terms"), href: "/terms", external: false, position: 1, zone: "landing-legal" as const },
        { id: "cooperation", label: t("footer.cooperation"), href: "/cooperation", external: false, position: 2, zone: "landing-legal" as const },
      ];

  return (
    <footer className="w-full bg-white text-black pt-16 md:pt-24 pb-8 overflow-hidden z-10 relative mt-auto">
      <div className="max-w-[1440px] mx-auto px-6 lg:px-20">
        <div className="flex flex-col md:flex-row justify-center items-center text-[10px] md:text-xs font-mono uppercase tracking-widest text-gray-500 gap-4 mb-16">
          <div className="flex flex-wrap justify-center gap-6">
            {legalLinks.map((item) => {
              const external = item.external || isExternalCmsHref(item.href);
              const href = external ? item.href : platformPageUrl(item.href, i18n.language);
              return (
                <a
                  key={item.id}
                  href={href}
                  target={external ? "_blank" : undefined}
                  rel={external ? "noopener noreferrer" : undefined}
                  className="hover:text-black transition-colors"
                >
                  {item.label}
                </a>
              );
            })}
          </div>
        </div>
      </div>

      <div className="w-full border-t border-black/10 pt-16 pb-8 md:pb-16 flex flex-col justify-center items-center">
        <h3 className="text-black font-bold uppercase tracking-widest text-sm mb-8">
          {t("footer.contacts")}
        </h3>
        <div className="flex flex-col items-center text-center gap-4">
          <a href={`mailto:${settings.contactEmail}`} className="text-2xl sm:text-3xl md:text-5xl font-black md:font-semibold hover:text-black transition-colors text-black">
            {settings.contactEmail}
          </a>
        </div>
      </div>
    </footer>
  );
}
