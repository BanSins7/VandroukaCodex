export type AlesyaLanguage = "ru" | "be" | "en" | "zh";

const CYRILLIC_RE = /[а-яё]/i;
const BELARUSIAN_RE = /[ўі]|прывітан|дзякуй|калі ласка|маршрут па|беларусі/i;
const CHINESE_RE = /[\u3400-\u9fff]/;
const LATIN_WORD_RE = /[A-Za-z][A-Za-z'’-]*/g;
const ENGLISH_SIGNAL_RE = /\b(i|im|i\'m|we|you|what|where|when|how|why|should|want|need|can|could|fly|flight|travel|trip|from|to|in|belarus|poland|minsk|brest|route|visit|hotel|museum|castle)\b/i;

export function detectAlesyaLanguage(message: string, locale?: string): AlesyaLanguage {
  const normalizedLocale = (locale ?? "").toLowerCase();
  const text = message.trim();

  // The language of the current message wins over the interface locale.
  // This is important for foreign travelers using an RU interface.
  if (CHINESE_RE.test(text)) return "zh";
  if (BELARUSIAN_RE.test(text)) return "be";
  if (CYRILLIC_RE.test(text)) return normalizedLocale.startsWith("be") ? "be" : "ru";

  const latinWords = text.match(LATIN_WORD_RE) ?? [];
  if (latinWords.length >= 3 || ENGLISH_SIGNAL_RE.test(text)) return "en";

  // Very short/neutral messages ("OK", "Mir") inherit the UI locale.
  if (normalizedLocale.startsWith("zh")) return "zh";
  if (normalizedLocale.startsWith("be")) return "be";
  if (normalizedLocale.startsWith("ru")) return "ru";
  if (normalizedLocale.startsWith("en")) return "en";
  return "en";
}

export function alesyaLanguageName(language: AlesyaLanguage): string {
  switch (language) {
    case "be":
      return "Belarusian";
    case "en":
      return "English";
    case "zh":
      return "Chinese";
    case "ru":
    default:
      return "Russian";
  }
}

export function localizeAlesyaLabel(
  key: "hotelSource" | "liveSearch" | "openSearch" | "budgetWarning" | "routeEstimate",
  language: AlesyaLanguage
): string {
  const labels: Record<AlesyaLanguage, Record<typeof key, string>> = {
    ru: {
      hotelSource: "Живой поиск",
      liveSearch: "Актуально из веба",
      openSearch: "Открыть поиск",
      budgetWarning: "Бюджетный риск",
      routeEstimate: "Оценка, проверьте детали",
    },
    be: {
      hotelSource: "Жывы пошук",
      liveSearch: "Актуальна з інтэрнэту",
      openSearch: "Адкрыць пошук",
      budgetWarning: "Рызыка для бюджэту",
      routeEstimate: "Ацэнка, праверце падрабязнасці",
    },
    en: {
      hotelSource: "Live search",
      liveSearch: "Fresh web result",
      openSearch: "Open search",
      budgetWarning: "Budget risk",
      routeEstimate: "Estimate, verify details",
    },
    zh: {
      hotelSource: "实时搜索",
      liveSearch: "最新网络结果",
      openSearch: "打开搜索",
      budgetWarning: "预算风险",
      routeEstimate: "估算值，请核实详情",
    },
  };
  return labels[language][key];
}

export function localizedAlesyaUnavailable(language: AlesyaLanguage): string {
  return {
    ru: "Извините, сервис временно недоступен. Попробуйте ещё раз.",
    be: "Прабачце, сэрвіс часова недаступны. Паспрабуйце яшчэ раз.",
    en: "Sorry, the service is temporarily unavailable. Please try again.",
    zh: "抱歉，服务暂时不可用。请稍后重试。",
  }[language];
}

/** Localized refusal for disallowed requests (without changing the scope decision). */
export function localizedAlesyaScopeReply(
  type: "off-topic" | "outside-belarus", language: AlesyaLanguage,
): string {
  const messages = {
    ru: { "off-topic": "Я — Алеся, гид BELTRIP. Помогу с маршрутами, местами и поездками по Беларуси.", "outside-belarus": "Я помогаю планировать поездки по Беларуси. Могу предложить маршрут и достопримечательности нашей страны." },
    be: { "off-topic": "Я — Алеся, гід BELTRIP. Дапамагу з маршрутамі, месцамі і паездкамі па Беларусі.", "outside-belarus": "Я дапамагаю планаваць паездкі па Беларусі. Магу прапанаваць маршрут і славутасці нашай краіны." },
    en: { "off-topic": "I'm Alesya, BELTRIP's travel guide. I can help with routes, places and trips in Belarus.", "outside-belarus": "I help plan trips in Belarus. I can suggest routes and attractions within the country." },
    zh: { "off-topic": "我是 BELTRIP 旅行向导阿列霞，可以帮助您规划白俄罗斯的路线、景点和行程。", "outside-belarus": "我专门帮助规划白俄罗斯境内的旅行，可以推荐当地路线和景点。" },
  } as const;
  return messages[language][type];
}
