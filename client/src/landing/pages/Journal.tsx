import { useEffect } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useTranslation } from "react-i18next";
import Footer from "../components/Footer";
import { articles } from "../data/articles";
import { useCmsArticles } from "../lib/cmsContent";
import { withMessages } from "@/i18n/withMessages";
import { localizeArticle } from "@/i18n/publicContent";
import { normalizeAppLocale, withLocale } from "@/i18n/locales";

function Journal() {
  const { t, i18n } = useTranslation();
  const locale = normalizeAppLocale(i18n.language);
  const cmsArticles = useCmsArticles(articles);
  const localizedArticles = cmsArticles.map((article) =>
    localizeArticle(article, locale),
  );

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  return (
    <div data-beltrip-page="journal" className="min-h-screen bg-white w-full flex flex-col">
      <main className="flex-1 w-full mx-auto px-4 md:px-6 pt-24 pb-16 md:pt-32 md:pb-24 text-black">
        {/* Back Button */}
        <Link href={withLocale("/", locale)} className="inline-flex items-center gap-2 text-sm font-bold uppercase tracking-widest hover:text-black transition-colors mb-12">
          <ArrowLeft className="w-5 h-5" />
          {t("journal.back")}
        </Link>

        {/* Header */}
        <div className="mb-10 md:mb-16">
          <h1 className="text-4xl sm:text-[60px] md:text-[90px] font-black uppercase tracking-tight leading-[0.9] text-black">
            {t("journal.title")}
          </h1>
          <p className="text-xl md:text-2xl text-gray-600 mt-6 max-w-3xl font-light">{t("journal.subtitle")}</p>
        </div>

        {/* Grid */}
        <div className="beltrip-landing-journal-grid grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 md:gap-6 lg:gap-8">
          {localizedArticles.map((article) => (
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
      </main>
      
      <Footer />
    </div>
  );
}

export default withMessages("articles", Journal);
