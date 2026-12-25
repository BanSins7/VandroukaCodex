import Link from "next/link";
import { articles } from "../data/articles";
import { useTranslation } from "react-i18next";
import { useCmsArticles } from "../lib/cmsContent";
import { withMessages } from "@/i18n/withMessages";
import { localizeArticle } from "@/i18n/publicContent";
import { normalizeAppLocale, withLocale } from "@/i18n/locales";

function JournalSection() {
  const { t, i18n } = useTranslation();
  const locale = normalizeAppLocale(i18n.language);
  const cmsArticles = useCmsArticles(articles);
  const displayArticles = cmsArticles
    .slice(0, 4)
    .map((article) => localizeArticle(article, locale));

  return (
    <section className="beltrip-landing-journal w-full bg-white py-24 md:py-32 px-4 md:px-6 text-black relative z-10">
      <div className="w-full mx-auto">
        <h2 className="text-[40px] md:text-[80px] font-black uppercase tracking-tight mb-12 text-black">
          {t('journal.title')}
        </h2>

        <div className="beltrip-landing-journal-grid grid grid-cols-2 md:grid-cols-4 gap-4 md:gap-6 lg:gap-8 mb-12">
          {displayArticles.map((article) => (
            <Link 
              key={article.id} 
              href={withLocale(`/article/${article.id}`, locale)}
              className="group relative aspect-square w-full overflow-hidden rounded-xl md:rounded-2xl transition-all duration-300 transform md:hover:-translate-y-2 block"
            >
              <img 
                src={article.image} 
                alt={article.title} 
                className="absolute inset-0 w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/50 to-transparent"></div>
              
              <div className="absolute top-4 left-4 z-10">
                <span className="bg-white/20 backdrop-blur-md border border-white/30 text-white text-[10px] md:text-xs font-medium px-4 py-1.5 rounded-full uppercase tracking-wider">
                  {article.tag}
                </span>
              </div>

              <div className="absolute bottom-0 left-0 p-4 md:p-6 w-full">
                <h3 className="text-xs sm:text-sm md:text-base font-bold uppercase text-white tracking-wide leading-snug group-hover:text-white/75 transition-colors max-w-[90%]">
                  {article.title}
                </h3>
              </div>
            </Link>
          ))}
        </div>

        <div className="flex justify-center">
          <Link 
            href={withLocale("/journal", locale)}
            className="bg-black hover:bg-neutral-800 text-white font-bold text-sm md:text-base uppercase tracking-widest py-4 px-10 rounded-full transition-colors flex items-center gap-2"
          >
            {t('journal.readAll')} 
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
              <polyline points="15 3 21 3 21 9" />
              <line x1="10" y1="14" x2="21" y2="3" />
            </svg>
          </Link>
        </div>
      </div>
    </section>
  );
}

export default withMessages("articles", JournalSection);
