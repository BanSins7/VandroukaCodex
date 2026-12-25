import type { AppLocale } from "./locales";

/**
 * `translation` holds the interface texts, `articles` and `events` hold the
 * editorial content that only some pages need. The browser downloads one
 * language of one namespace at a time; the server has all of them at hand.
 */
export type I18nNamespace = "translation" | "articles" | "events";
export type Messages = Record<string, unknown>;
type MessagesModule = { default: Messages };

const LOADERS: Record<AppLocale, Record<I18nNamespace, () => Promise<MessagesModule>>> = {
  ru: {
    translation: () => import("./locales/ru/translation.json"),
    articles: () => import("./locales/ru/articles.json"),
    events: () => import("./locales/ru/events.json"),
  },
  be: {
    translation: () => import("./locales/be/translation.json"),
    articles: () => import("./locales/be/articles.json"),
    events: () => import("./locales/be/events.json"),
  },
  en: {
    translation: () => import("./locales/en/translation.json"),
    articles: () => import("./locales/en/articles.json"),
    events: () => import("./locales/en/events.json"),
  },
  zh: {
    translation: () => import("./locales/zh/translation.json"),
    articles: () => import("./locales/zh/articles.json"),
    events: () => import("./locales/zh/events.json"),
  },
};

/** Texts as shipped, without CMS overrides. */
const bundled = new Map<string, Messages>();
const pending = new Map<string, Promise<void>>();
const bundleKey = (locale: AppLocale, namespace: I18nNamespace) => `${locale}/${namespace}`;

type Listener = (locale: AppLocale, namespace: I18nNamespace, messages: Messages) => void;
let listener: Listener | undefined;

/** i18next keeps its own copy of every text that arrives. */
export function onMessages(next: Listener): void {
  listener = next;
  for (const [key, messages] of bundled) {
    const [locale, namespace] = key.split("/") as [AppLocale, I18nNamespace];
    next(locale, namespace, messages);
  }
}

export function bundledMessages(locale: AppLocale, namespace: I18nNamespace = "translation"): Messages | undefined {
  return bundled.get(bundleKey(locale, namespace));
}

export function registerMessages(locale: AppLocale, namespace: I18nNamespace, messages: Messages): void {
  const key = bundleKey(locale, namespace);
  if (bundled.has(key)) return;
  bundled.set(key, messages);
  listener?.(locale, namespace, messages);
}

export function loadMessages(locale: AppLocale, namespace: I18nNamespace): Promise<void> {
  const key = bundleKey(locale, namespace);
  let request = pending.get(key);
  if (!request) {
    request = LOADERS[locale][namespace]().then((module) => registerMessages(locale, namespace, module.default));
    pending.set(key, request);
    // A failed download may be repeated later.
    request.catch(() => pending.delete(key));
  }
  return request;
}

function serverResources(): Partial<Record<AppLocale, Record<I18nNamespace, Messages>>> {
  // The bundler removes this branch from browser code, and the texts with it.
  if (typeof window === "undefined") {
    /* eslint-disable @typescript-eslint/no-require-imports */
    return {
      ru: {
        translation: require("./locales/ru/translation.json"),
        articles: require("./locales/ru/articles.json"),
        events: require("./locales/ru/events.json"),
      },
      be: {
        translation: require("./locales/be/translation.json"),
        articles: require("./locales/be/articles.json"),
        events: require("./locales/be/events.json"),
      },
      en: {
        translation: require("./locales/en/translation.json"),
        articles: require("./locales/en/articles.json"),
        events: require("./locales/en/events.json"),
      },
      zh: {
        translation: require("./locales/zh/translation.json"),
        articles: require("./locales/zh/articles.json"),
        events: require("./locales/zh/events.json"),
      },
    };
    /* eslint-enable @typescript-eslint/no-require-imports */
  }
  return {};
}

for (const [locale, namespaces] of Object.entries(serverResources())) {
  for (const [namespace, messages] of Object.entries(namespaces)) {
    registerMessages(locale as AppLocale, namespace as I18nNamespace, messages);
  }
}
