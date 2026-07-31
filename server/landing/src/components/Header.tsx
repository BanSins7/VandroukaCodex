import { Link, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { platformAuthUrl, platformPlannerUrl } from "../lib/platformUrl";
import { SUPPORTED_LOCALES, withLocale, useLocalizedPath, type AppLocale } from "../lib/locale";

export default function Header() {
  const { t, i18n } = useTranslation();
  const { locale, href } = useLocalizedPath();
  const navigate = useNavigate();
  const location = useLocation();
  const authUrl = platformAuthUrl(locale);
  const plannerUrl = platformPlannerUrl(locale);

  const changeLanguage = async (nextLocale: AppLocale) => {
    localStorage.setItem("vandrouka.language.preference", nextLocale);
    document.cookie = `vandrouka.language=${nextLocale};path=/;max-age=31536000;samesite=lax${window.location.protocol === "https:" ? ";secure" : ""}`;
    document.documentElement.lang = nextLocale;
    await i18n.changeLanguage(nextLocale);
    navigate(withLocale(`${location.pathname}${location.search}${location.hash}`, nextLocale), { replace: true });
  };

  return (
    <header className="fixed top-0 left-0 w-full z-50 flex items-center justify-between px-4 py-4 sm:px-6 sm:py-6 lg:px-12 border-b border-white/20 shadow-[0_4px_30px_rgba(0,0,0,0.05)] backdrop-blur-md bg-white/40 transition-all duration-300">
      {/* Logo */}
      <Link to={href("/")} className="flex items-center gap-2 cursor-pointer group">
        <span className="text-black text-2xl font-black tracking-tighter uppercase shrink-0">
          {t('header.brand')}
        </span>
      </Link>

      {/* Buttons */}
      <div className="flex items-center gap-4 lg:gap-6">
        <a href={plannerUrl} className="text-black text-sm font-bold hover:text-black/70 transition-colors hidden md:block">
          {t('header.planner')}
        </a>
        <label className="sr-only" htmlFor="landing-language">{t("languageSwitcher.title")}</label>
        <select
          id="landing-language"
          value={locale}
          onChange={(event) => void changeLanguage(event.target.value as AppLocale)}
          className="rounded-full border border-black/15 bg-white/70 px-3 py-2 text-xs font-bold uppercase text-black"
          aria-label={t("languageSwitcher.title")}
        >
          {SUPPORTED_LOCALES.map((code) => (
            <option key={code} value={code}>
              {code === "ru" ? "Русский" : code === "be" ? "Беларуская" : code === "en" ? "English" : "简体中文"}
            </option>
          ))}
        </select>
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
