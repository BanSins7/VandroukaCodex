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
  const ru: Record<typeof key, string> = {
    hotelSource: "Живой поиск",
    liveSearch: "Актуально из веба",
    openSearch: "Открыть поиск",
    budgetWarning: "Бюджетный риск",
    routeEstimate: "Оценка, проверьте детали",
  };
  const en: Record<typeof key, string> = {
    hotelSource: "Live search",
    liveSearch: "Fresh web result",
    openSearch: "Open search",
    budgetWarning: "Budget risk",
    routeEstimate: "Estimate, verify details",
  };

  return language === "en" || language === "zh" ? en[key] : ru[key];
}
