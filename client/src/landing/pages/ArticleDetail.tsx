import { useEffect } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useTranslation } from "react-i18next";
import Footer from "../components/Footer";
import Header from "../components/Header";
import { articles } from "../data/articles";
import { useCmsArticles } from "../lib/cmsContent";
import { withMessages } from "@/i18n/withMessages";
import { localizeArticle } from "@/i18n/publicContent";
import { normalizeAppLocale, withLocale } from "@/i18n/locales";

function ArticleDetail({ id }: { id: string }) {
  const { t, i18n } = useTranslation();
  const locale = normalizeAppLocale(i18n.language);
  const cmsArticles = useCmsArticles(articles);
  const sourceArticle = cmsArticles.find(a => a.id === id);
  const article = sourceArticle ? localizeArticle(sourceArticle, locale) : null;

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [id]);

  if (!article) {
    return (
      <div className="bg-white min-h-screen text-black flex items-center justify-center">
        <h1 className="text-2xl font-bold">{t("article.notFound")}</h1>
      </div>
    );
  }

  return (
    <div data-beltrip-page="article" className="bg-white min-h-screen text-black font-sans flex flex-col">
      <Header />
      
      <main className="flex-1 w-full flex flex-col items-center">
        {/* Banner with Title inside */}
        <div className="w-full h-[60vh] min-h-[500px] relative flex flex-col justify-end">
          <img 
            src={article.image} 
            alt={article.title} 
            className="absolute inset-0 w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-white via-white/60 to-transparent"></div>
          
          <div className="relative z-10 w-full max-w-[1000px] mx-auto px-6 pb-16">
            <Link href={withLocale("/journal", locale)} className="inline-flex items-center gap-3 bg-black text-white hover:bg-black/80 transition-colors uppercase tracking-widest text-sm md:text-base font-bold mb-10 px-6 py-3 rounded-full drop-shadow-md">
              <ArrowLeft size={18} />
              {t("article.back")}</Link>
            
            <span className="block w-fit bg-white/20 backdrop-blur-md border border-black/10 text-black text-xs font-medium px-4 py-1.5 rounded-full uppercase tracking-wider mb-6">
              {article.tag}
            </span>
            
            <h1 className="text-[32px] sm:text-[40px] md:text-[56px] leading-[1.1] font-black tracking-tight text-black uppercase drop-shadow-lg">
              {article.title}
            </h1>
          </div>
        </div>

        {/* Content Section */}
        <div className="w-full bg-white">
          <div className="max-w-[1000px] mx-auto px-6 py-16 md:py-24">
            <div className="space-y-8">
              {article.content.map((block, i) => {
                if (block.type === 'paragraph') {
                  return (
                    <p key={i} className="text-black/80 text-lg md:text-xl font-light leading-relaxed">
                      {block.text}
                    </p>
                  );
                } else if (block.type === 'header') {
                  return (
                    <h2 key={i} className="text-2xl md:text-3xl font-black uppercase text-black tracking-tight mt-12 mb-6">
                      {block.text}
                    </h2>
                  );
                } else if (block.type === 'list' && block.items) {
                  return (
                    <ul key={i} className="space-y-4 my-8">
                      {block.items.map((item, j) => {
                        const [boldPart, ...rest] = item.split(':');
                        if (rest.length > 0) {
                          return (
                            <li key={j} className="text-black/80 text-lg md:text-xl font-light leading-relaxed flex items-start">
                              <span className="text-black mr-3 mt-2 block w-1.5 h-1.5 rounded-full bg-black shrink-0 bg-opacity-70"></span>
                              <span>
                                <strong className="font-bold text-black uppercase text-sm tracking-wide">{boldPart.trim()}:</strong> 
                                {rest.join(':')}
                              </span>
                            </li>
                          );
                        }
                        return (
                          <li key={j} className="text-black/80 text-lg md:text-xl font-light leading-relaxed flex items-start">
                             <span className="text-black mr-3 mt-2 block w-1.5 h-1.5 rounded-full bg-black shrink-0"></span>
                            {item}
                          </li>
                        );
                      })}
                    </ul>
                  );
                } else if (block.type === 'image' && block.src) {
                  return (
                    <div key={i} className="my-10 rounded-2xl overflow-hidden relative aspect-video w-full group">
                      <img src={block.src} alt={block.alt || ''} className={`absolute inset-0 w-full h-full object-cover transition-transform duration-700 group-hover:scale-105 ${block.imagePosition || 'object-center'}`} />
                    </div>
                  );
                }
                return null;
              })}
            </div>
            
            <div className="mt-24 pt-16 border-t border-black/10 text-center">
              <h3 className="text-3xl md:text-5xl font-black uppercase tracking-tight mb-6 text-black">{t("article.likedTitle")}</h3>
              <p className="text-gray-600 mb-10 font-light text-lg">{t("article.likedText")}</p>
              <Link href={withLocale("/events", locale)} className="bg-black hover:bg-neutral-800 text-white font-extrabold uppercase tracking-widest text-sm md:text-base py-5 px-10 rounded-full transition-all drop-shadow-lg scale-100 hover:scale-105 inline-block">
                {t("article.cta")}
              </Link>
            </div>
          </div>
        </div>
      </main>
      
      <Footer />
    </div>
  );
}

export default withMessages("articles", ArticleDetail);
