/**
 * Texts of calendar events in the visitor's language. Identity, dates,
 * coordinates, prices, photos and links always stay those of the canonical
 * Russian record.
 *
 * A translation belongs to the exact Russian text of the verified snapshot. If
 * an editor changes that text in the CMS, the old translation is not shown.
 */
import { EVENT_CATEGORY_SOURCE, getEventById, type AppEvent, type EventCategoryId } from "@/landing/data/eventsData";
import { normalizeAppLocale, type AppLocale } from "./locales";
import { bundledMessages } from "./messages";

const LOCALIZED_FIELDS = ["title", "description", "location", "organizer", "dateLabel"] as const;
type EventTexts = {
  /** Texts of event cards from earlier calendars, by event id. */
  archive: Record<string, Partial<AppEvent>>;
  calendar: Record<string, Partial<Record<(typeof LOCALIZED_FIELDS)[number], string>>>;
};

function eventTexts(locale: AppLocale): EventTexts | undefined {
  return bundledMessages(locale, "events") as EventTexts | undefined;
}

const CATEGORY_TRANSLATIONS: Record<string, Record<AppLocale, string>> = {
  "СПОРТИВНЫЙ": { ru: "СПОРТИВНЫЙ", be: "СПАРТЫЎНЫ", en: "SPORTS", zh: "体育活动" },
  "АКТИВНЫЙ": { ru: "АКТИВНЫЙ", be: "АКТЫЎНЫ", en: "ACTIVE", zh: "户外活动" },
  "СОБЫТИЙНЫЙ": { ru: "СОБЫТИЙНЫЙ", be: "ПАДЗЕЙНЫ", en: "EVENT", zh: "活动" },
  "РЕЛИГИОЗНЫЙ": { ru: "РЕЛИГИОЗНЫЙ", be: "РЭЛІГІЙНЫ", en: "RELIGIOUS", zh: "宗教活动" },
  "ОХОТНИЧИЙ": { ru: "ОХОТНИЧИЙ", be: "ПАЛЯЎНІЧЫ", en: "HUNTING", zh: "狩猎活动" },
  "ОБРАЗОВАТЕЛЬНЫЙ": { ru: "ОБРАЗОВАТЕЛЬНЫЙ", be: "АДУКАЦЫЙНЫ", en: "EDUCATIONAL", zh: "教育活动" },
  "ИСТОРИКО-КУЛЬТУРНЫЙ": { ru: "ИСТОРИКО-КУЛЬТУРНЫЙ", be: "ГІСТОРЫКА-КУЛЬТУРНЫ", en: "HISTORY & CULTURE", zh: "历史与文化" },
  "ЛЕЧЕБНО-ОЗДОРОВИТЕЛЬНЫЙ": { ru: "ЛЕЧЕБНО-ОЗДОРОВИТЕЛЬНЫЙ", be: "ЛЯЧЭБНА-АЗДАРАЎЛЕНЧЫ", en: "HEALTH & WELLNESS", zh: "疗养与健康" },
  "АГРОЭКОТУРИЗМ": { ru: "АГРОЭКОТУРИЗМ", be: "АГРАЭКАТУРЫЗМ", en: "RURAL ECOTOURISM", zh: "乡村生态旅游" },
  "ГАСТРОНОМИЧЕСКИЙ": { ru: "ГАСТРОНОМИЧЕСКИЙ", be: "ГАСТРАНАМІЧНЫ", en: "FOOD & DRINK", zh: "美食活动" },
  "ЭКОЛОГИЧЕСКИЙ": { ru: "ЭКОЛОГИЧЕСКИЙ", be: "ЭКАЛАГІЧНЫ", en: "ECOLOGICAL", zh: "生态活动" },
  "ПРОМЫШЛЕННЫЙ": { ru: "ПРОМЫШЛЕННЫЙ", be: "ПРАМЫСЛОВЫ", en: "INDUSTRIAL", zh: "工业参观" },
};

export function translateEventCategory(sourceCategory: string, locale?: string | null): string {
  return CATEGORY_TRANSLATIONS[sourceCategory]?.[normalizeAppLocale(locale)] ?? sourceCategory;
}

export function localizeVerifiedCalendarEvent(event: AppEvent, locale?: string | null): AppEvent {
  const selected = normalizeAppLocale(locale);
  if (selected === "ru") return event;

  const category = translateEventCategory(event.category, selected);
  const priceTranslations: Record<string, Record<Exclude<AppLocale, "ru">, string>> = {
    "Бесплатно": { be: "Бясплатна", en: "Free", zh: "免费" },
    "Бесплатный вход на мероприятие": { be: "Бясплатны ўваход", en: "Free admission", zh: "免费入场" },
    "Бесплатно; в афише рекомендовалось взять гостинцы для жителей деревень": {
      be: "Бясплатна; у афішы раілі прынесці пачастункі для жыхароў вёсак",
      en: "Free; visitors were encouraged to bring treats for local villagers",
      zh: "免费；活动海报建议游客为村民带一些小礼物或食品",
    },
    "28 BYN — взрослые; 22 BYN — студенты; 15 BYN — школьники; дети до 6 лет — бесплатно": {
      be: "28 BYN — дарослыя; 22 BYN — студэнты; 15 BYN — школьнікі; дзеці да 6 гадоў — бясплатна",
      en: "28 BYN adults; 22 BYN students; 15 BYN schoolchildren; free for children under 6",
      zh: "成人28白俄罗斯卢布；大学生22卢布；中小学生15卢布；6岁以下儿童免费",
    },
    "Зависела от мероприятия; например, билеты на торжественное открытие 11.07.2024 стоили 60–230 BYN, на торжественное закрытие 14.07.2024 — 45–165 BYN": {
      be: "Залежала ад падзеі; білеты на адкрыццё 11.07.2024 каштавалі 60–230 BYN, на закрыццё 14.07.2024 — 45–165 BYN",
      en: "Varied by event; opening ceremony tickets on 11 July 2024 were 60–230 BYN; closing ceremony tickets on 14 July were 45–165 BYN",
      zh: "价格因活动而异；2024年7月11日开幕式门票60–230白俄罗斯卢布，7月14日闭幕式门票45–165卢布",
    },
    "15 BYN за концерт по опубликованной фестивальной афише": {
      be: "15 BYN за канцэрт паводле апублікаванай фестывальнай афішы",
      en: "15 BYN per concert according to the published festival programme",
      zh: "根据公布的音乐节节目表，每场音乐会15白俄罗斯卢布",
    },
    "Гала-концерт 26.10.2024 — 20 BYN; для студентов и учащихся — 10 BYN": {
      be: "Гала-канцэрт 26.10.2024 — 20 BYN; для студэнтаў і вучняў — 10 BYN",
      en: "Gala concert on 26 October 2024: 20 BYN; students and schoolchildren: 10 BYN",
      zh: "2024年10月26日庆典音乐会：20白俄罗斯卢布；大学生和中小学生10卢布",
    },
    "Зависела от конкретного спектакля и концерта": {
      be: "Залежала ад канкрэтнага спектакля або канцэрта",
      en: "Varied by performance or concert",
      zh: "因具体演出或音乐会而异",
    },
  };
  const price = event.price && priceTranslations[event.price]
    ? priceTranslations[event.price][selected]
    : event.price;
  const snapshot = getEventById(event.id);
  const translated = eventTexts(selected)?.calendar[event.id];
  if (!translated || !snapshot || snapshot.title !== event.title) {
    return { ...event, category, price };
  }

  const result: AppEvent = { ...event, category, price };
  for (const field of LOCALIZED_FIELDS) {
    const value = translated[field];
    if (value?.trim() && snapshot[field] && snapshot[field] === event[field]) result[field] = value;
  }
  return result;
}

/** Put withMessages("events", …) around the component that renders the result. */
export function localizeEvent(event: AppEvent, locale?: string | null): AppEvent {
  const archived = eventTexts(normalizeAppLocale(locale))?.archive[event.id];
  return localizeVerifiedCalendarEvent({ ...event, ...archived }, locale);
}

export function localizedEventCategory(category: EventCategoryId, locale?: string | null): string {
  // Fixed, reviewed taxonomy: it never depends on which event uses a category.
  return translateEventCategory(EVENT_CATEGORY_SOURCE[category], locale);
}
