export type AlesyaLanguage = "ru" | "be" | "en" | "zh";

const CYRILLIC_RE = /[а-яё]/i;
const BELARUSIAN_RE = /[ўі]|прывітан|дзякуй|калі ласка|маршрут па|беларусі/i;
const CHINESE_RE = /[\u3400-\u9fff]/;

export function detectAlesyaLanguage(message: string, locale?: string): AlesyaLanguage {
  const normalizedLocale = (locale ?? "").toLowerCase();
  const text = message.trim();

  if (CHINESE_RE.test(text) || normalizedLocale.startsWith("zh")) return "zh";
  if (BELARUSIAN_RE.test(text) || normalizedLocale.startsWith("be")) return "be";
  if (CYRILLIC_RE.test(text) || normalizedLocale.startsWith("ru")) return "ru";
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
