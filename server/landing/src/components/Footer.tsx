import { useTranslation } from "react-i18next";
import { useLocalizedPath } from "../lib/locale";
import { platformPageUrl } from "../lib/platformUrl";

export default function Footer() {
  const { t } = useTranslation();
  const { locale } = useLocalizedPath();

  return (
    <footer className="w-full bg-white text-black pt-16 md:pt-24 pb-8 overflow-hidden z-10 relative mt-auto">
      <div className="max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-20">
        <div className="flex flex-col md:flex-row justify-center items-center text-[10px] md:text-xs font-mono uppercase tracking-widest text-gray-500 gap-4 mb-16">
          <div className="flex gap-6">
            <a href={platformPageUrl("/privacy", locale)} className="hover:text-black transition-colors">{t('footer.privacy')}</a>
            <a href={platformPageUrl("/terms", locale)} className="hover:text-black transition-colors">{t('footer.terms')}</a>
            <a href={platformPageUrl("/cooperation", locale)} className="hover:text-black transition-colors">{t('footer.cooperation')}</a>
          </div>
        </div>
      </div>

      <div className="w-full border-t border-black/10 pt-16 pb-8 md:pb-16 flex flex-col justify-center items-center">
        <h3 className="text-black font-bold uppercase tracking-widest text-sm mb-8">
          {t('footer.contacts')}
        </h3>
        <div className="flex flex-col items-center text-center gap-4">
          <a href="mailto:hello@beltripplanner.com" className="text-2xl sm:text-3xl md:text-5xl font-black md:font-semibold hover:text-black transition-colors text-black">
            hello@beltripplanner.com
          </a>
          <a href="tel:+375291234567" className="text-2xl md:text-4xl font-bold hover:text-black transition-colors text-black">
            +375 29 123 45 67
          </a>
        </div>
      </div>
    </footer>
  );
}
