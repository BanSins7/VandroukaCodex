import Link from "next/link";
import { useTranslation } from "react-i18next";
import { platformAuthUrl, platformPlannerUrl } from "../lib/platformUrl";

export default function Header() {
  const { t, i18n } = useTranslation();
  const authUrl = platformAuthUrl(i18n.language);
  const plannerUrl = platformPlannerUrl(i18n.language);

  return (
    <header className="fixed top-0 left-0 w-full z-50 flex items-center justify-between px-4 py-4 sm:px-6 sm:py-6 lg:px-12 border-b border-white/20 shadow-[0_4px_30px_rgba(0,0,0,0.05)] backdrop-blur-md bg-white/40 transition-all duration-300">
      {/* Logo */}
      <Link href="/" className="flex items-center gap-2 cursor-pointer group">
        <img
          src="/beltrip-logo.webp"
          alt="BELTRIP — AI travel planner for Belarus"
          className="block w-auto object-contain"
          style={{ height: "48px", width: "auto", maxWidth: "190px" }}
        />
      </Link>

      {/* Buttons */}
      <div className="flex items-center gap-4 lg:gap-6">
        <a href={plannerUrl} className="text-black text-sm font-bold hover:text-black/70 transition-colors hidden md:block">
          {t('header.planner')}
        </a>
        <a href={authUrl} className="text-black text-sm font-medium hover:text-black transition-colors hidden sm:block">
          {t('header.login')}
        </a>
        <a href={authUrl} className="px-6 py-2 bg-black text-white text-sm font-bold rounded-full hover:bg-neutral-800 transition-all shrink-0">
          {t('header.register')}
        </a>
      </div>
    </header>
  );
}
