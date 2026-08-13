import { createChatCompletion, isAiConfigured } from "@/lib/aiProvider";
import { alesyaLanguageName, detectAlesyaLanguage, type AlesyaLanguage } from "@/lib/alesyaLocalization";

export type AlesyaSurface =
  | "group-chat"
  | "dashboard"
  | "onboarding"
  | "trip-section"
  | "legacy-chat";

export type AlesyaScopeType =
  | "travel"
  | "route"
  | "platform"
  | "section-help"
  | "greeting"
  | "off-topic"
  | "outside-belarus";

export interface AlesyaScopeResult {
  allowed: boolean;
  type: AlesyaScopeType;
  wantsRoute: boolean;
  reply?: string;
}

export type AlesyaPromptMode = "reply" | "clarify" | "summary";

export interface AlesyaTripContext {
  tripId?: string;
  tripName?: string;
  memberCount?: number;
  memberNames?: string[];
  startDate?: string;
  endDate?: string;
  destination?: string;
  departure?: string;
  tripGoal?: string;
  budgetPlanned?: number;
  budgetCurrency?: string;
  places?: string[];
  tripBrief?: string;
  recentThread?: string;
  clarifyingHint?: string;
  sectionTitle?: string;
  onboardingStep?: string;
  dashboardView?: string;
  locale?: string;
  outputLanguage?: AlesyaLanguage;
  budgetGuard?: string;
  budgetAllocation?: {
    transport: number;
    stay: number;
    food: number;
    fun: number;
  };
}

/** Belarus destinations / markers — trip should involve Belarus */
const BELARUS_STEMS = [
  "беларус", "belarus", "белорус", "минск", "брест", "витебск", "гомель", "гродно",
  "могилев", "могилёв", "полоцк", "орша", "мозыр", "солигорск", "лида", "пинск",
  "баранович", "бобруйск", "мир", "несвиж", "беловеж", "свитяз", "браслав",
  "геродотов", "геродот", "море геродота", "припят", "полесь",
  "naroch", "нароч", "grodno", "minsk", "brest",
];

/** Foreign cities / countries — allowed as departure, blocked as sole destination */
const FOREIGN_STEMS = [
  "росси", "украин", "польш", "литв", "латви", "эстони", "герман", "франци",
  "испани", "итали", "турци", "егип", "таиланд", "кита", "япони", "сша", "америк",
  "европ", "ази", "африк", "москв", "moscow", "киев", "kyiv", "варшав", "warsaw",
  "вильню", "vilnius", "риг", "riga", "таллин", "tallinn", "берлин", "berlin",
  "париж", "paris", "рим", "rome", "мадрид", "madrid", "стамбул", "istanbul",
  "дубай", "dubai", "бангкок", "bangkok", "токио", "tokyo", "нью-йорк", "лондон",
  "london", "праг", "prague", "будапешт", "budapest", "вен", "amsterdam", "брюссел",
  "лиссабон", "lisbon", "барселон", "barcelona",
  // Доп. русские/мировые города, по которым приходили ложные пропуски
  "питер", "санкт-петер", "санкт петер", "petersburg", "spb",
  "сочи", "sochi", "казан", "kazan", "новосибирск", "екатеринбург",
  "нижний новгород", "владивосток", "калининград",
  "тбилиси", "tbilisi", "ереван", "yerevan", "баку", "baku",
  "алматы", "almaty", "ташкент", "tashkent",
  "анкара", "ankara", "измир", "izmir",
  // Азия
  "гонконг", "hong kong", "hongkong", "сингапур", "singapore", "куала-лумпур", "kuala lumpur",
  "шанхай", "shanghai", "пекин", "beijing", "сеул", "seoul", "осак", "osaka", "киот", "kyoto",
  "ханой", "hanoi", "хошимин", "ho chi minh", "джакарт", "jakarta", "мумба", "mumbai",
  "дели", "delhi", "бомбе", "тегеран", "tehran",
  // Океания / Сев. Америка / Лат. Америка
  "сидней", "sydney", "мельбурн", "melbourne", "окленд", "auckland",
  "сан-франциско", "san francisco", "лос-анджелес", "los angeles",
  "торонто", "toronto", "монреаль", "montreal", "ванкувер", "vancouver",
  "мехико", "mexico city", "буэнос-айрес", "buenos aires", "рио-де-жанейро", "rio de janeiro",
  "сан-паулу", "sao paulo",
  // Африка
  "каир", "cairo", "марракеш", "marrakech", "касабланка", "casablanca",
  "найроби", "nairobi", "кейптаун", "cape town", "йоханнесбург", "johannesburg",
];

const DEPARTURE_PREFIX =
  /\b(из|от|from|выезд\s+из|выезжа\w*\s+из|ед\w*\s+из|добр\w*\s+из|приех\w*\s+из|отправлен\w*\s+из|лет\w*\s+из|прилёт\s+из|прилет\w*\s+из)\s+/i;

const DESTINATION_PREFIX =
  /\b(в|до|to|поездк\w*\s+в|маршрут\s+в|ехать\s+в|съездить\s+в|поехать\s+в|отдых\w*\s+в|туризм\s+в|что\s+посмотреть\s+в|путешеств\w*\s+в|тур\s+в|тур\s+по|поездк\w*\s+по)\s+/i;

function containsStem(text: string, stems: string[]): boolean {
  return stems.some((s) => text.includes(s));
}

function sliceAfterMatch(text: string, pattern: RegExp, maxLen = 48): string {
  const match = pattern.exec(text);
  if (!match) return "";
  const start = match.index + match[0].length;
  return text.slice(start, start + maxLen);
}

/** True when the trip destination is outside Belarus (not merely departing from abroad). */
function isOutsideBelarusTripIntent(message: string): boolean {
  const lower = message.toLowerCase();

  const hasBelarus = containsStem(lower, BELARUS_STEMS);
  const hasForeign = containsStem(lower, FOREIGN_STEMS);

  if (!hasForeign) return false;

  // Cross-border INTO Belarus: "из Варшавы в Минск", "from Warsaw to Brest"
  if (hasBelarus) {
    const depSlice = sliceAfterMatch(lower, DEPARTURE_PREFIX);
    const destSlice = sliceAfterMatch(lower, DESTINATION_PREFIX);

    const depForeign = depSlice && containsStem(depSlice, FOREIGN_STEMS);
    const destBelarus = destSlice && containsStem(destSlice, BELARUS_STEMS);

    if (depForeign && destBelarus) return false;
    if (hasBelarus && depForeign) return false;
    if (hasBelarus && !destSlice) return false;
  }

  // Departure from abroad without explicit BY — still OK (planning entry / transport)
  const depSlice = sliceAfterMatch(lower, DEPARTURE_PREFIX);
  if (depSlice && containsStem(depSlice, FOREIGN_STEMS)) {
    const destSlice = sliceAfterMatch(lower, DESTINATION_PREFIX);
    if (!destSlice || containsStem(destSlice, BELARUS_STEMS) || hasBelarus) {
      return false;
    }
  }

  // Foreign place as destination: "маршрут в Варшаву", "поездка в Польшу"
  const destSlice = sliceAfterMatch(lower, DESTINATION_PREFIX);
  if (destSlice && containsStem(destSlice, FOREIGN_STEMS) && !containsStem(destSlice, BELARUS_STEMS)) {
    return true;
  }

  // "тур по Европе", "путешествие по Польше" without Belarus
  if (/\b(тур|поездк\w*|путешеств\w*|маршрут)\s+по\s+/i.test(lower)) {
    const tourSlice = lower.replace(/^[\s\S]*?\b(тур|поездк\w*|путешеств\w*|маршрут)\s+по\s+/i, "").slice(0, 40);
    if (containsStem(tourSlice, FOREIGN_STEMS) && !hasBelarus) {
      return true;
    }
  }

  // Standalone foreign tourism: "что посмотреть в Варшаве"
  if (/\b(что\s+посмотреть|куда\s+сходить|достопримечательност)\s+в\s+/i.test(lower)) {
    const sightSlice = sliceAfterMatch(lower, /\b(что\s+посмотреть|куда\s+сходить|достопримечательност)\s+в\s+/i);
    if (containsStem(sightSlice, FOREIGN_STEMS) && !hasBelarus) {
      return true;
    }
  }

  return false;
}

const OFF_TOPIC_PATTERNS = [
  /\b(напиши|сгенерируй|создай|write)\b.*\b(код|скрипт|программ|python|javascript|java|code|script)\b/i,
  /\b(рецепт|приготовь|как варить|как жарить)\b/i,
  /\b(домашн|контрольн|реферат|эссе|курсов)\b/i,
  /\b(политик|выбор|войн|путин|трамп|байден)\b/i,
  /\b(крипт|биткоин|акци|форекс|трейдинг)\b/i,
  /\b(диагноз|лечен|таблетк|врач|болезн)\b/i,
  /\b(homework|essay|thesis)\b/i,
  /\bpython\b/i,
  /\bнапиши\b.*\bкод\b/i,
];

const GREETING_PATTERN =
  /^(привет|здрав|добр|hi|hello|hey|салют|добрый|доброе|доброй|дзякуй|прывітанне)(\s|$|[!.,])/i;

const SECTION_HELP_PATTERN =
  /(где кнопк|как добавить|как приглас|как изменить|что здесь|как работает|покажи где|где найти|как открыть|как пользоваться|highlight|show me where)/i;

const ROUTE_ACTION_PATTERN =
  /\b(добавь|добавить|включи|включить|закинь|убери|убрать|удали|удалить|замени|заменить|перестрой|переделай|rebuild|add|remove|include)\b/i;

const ROUTE_CONTEXT_PATTERN =
  /\b(туда|сюда|маршрут|route|stop|точк|локац|мест|поездк|trip)\b/i;

function isAmbiguousRouteEdit(message: string, surface: AlesyaSurface): boolean {
  if (surface !== "group-chat" && surface !== "trip-section" && surface !== "onboarding") return false;
  if (!ROUTE_ACTION_PATTERN.test(message)) return false;
  return ROUTE_CONTEXT_PATTERN.test(message) || /@\s*алес|@\s*ales/i.test(message);
}

export const ALESYA_OUTSIDE_BELARUS_REPLY =
  "Я специализируюсь только на путешествиях по Беларуси 🇧🇾 Могу помочь спланировать маршрут по нашей стране — замки, природа, города. Куда хотите поехать внутри Беларуси?";

export const ALESYA_OFF_TOPIC_REPLY =
  "Я — Алеся, AI-гид Vandrouka по путешествиям в Беларуси. С радостью помогу с маршрутом, местами, транспортом, бюджетом или планированием поездки. Что из этого вас интересует?";

function isExplicitOffTopic(message: string): boolean {
  return OFF_TOPIC_PATTERNS.some((p) => p.test(message));
}

function isGreeting(message: string): boolean {
  const trimmed = message.trim();
  if (!trimmed || trimmed.length > 80) return false;
  return GREETING_PATTERN.test(trimmed);
}

function scopeTypeToResult(
  type: AlesyaScopeType,
  reply?: string | null
): AlesyaScopeResult {
  const allowed =
    type === "travel" ||
    type === "route" ||
    type === "platform" ||
    type === "section-help" ||
    type === "greeting";

  return {
    allowed,
    type,
    wantsRoute: type === "route",
    reply:
      reply ??
      (type === "outside-belarus"
        ? ALESYA_OUTSIDE_BELARUS_REPLY
        : type === "off-topic"
          ? ALESYA_OFF_TOPIC_REPLY
          : undefined),
  };
}

function surfaceScopeHint(surface: AlesyaSurface): string {
  switch (surface) {
    case "onboarding":
      return "Поверхность: онбординг — помогай настраивать параметры поездки (тип, даты, бюджет, маршрут, транспорт).";
    case "dashboard":
      return "Поверхность: дашборд — помогай начать планирование, выбрать направление внутри Беларуси.";
    case "trip-section":
      return "Поверхность: личный раздел Алеси — отвечай и на обычные вопросы. Контекст поездки используй там, где он уместен; для неясной команды сначала уточни объект изменения.";
    case "group-chat":
      return "Поверхность: групповой чат поездки — помогай группе планировать совместно.";
    case "legacy-chat":
      return "Поверхность: чат планирования — помогай собрать маршрут и детали поездки.";
  }
}

export function buildAlesyaSystemPrompt(options: {
  surface: AlesyaSurface;
  mode?: AlesyaPromptMode;
  trip?: AlesyaTripContext;
  userMessage?: string;
}): string {
  const { surface, mode = "reply", trip } = options;
  const outputLanguage =
    trip?.outputLanguage ?? detectAlesyaLanguage(options.userMessage ?? "", trip?.locale);
  const outputLanguageName = alesyaLanguageName(outputLanguage);
  const conversationScopeRule = surface === "trip-section"
    ? "- Отвечай прямо и на обычные вопросы пользователя, не только о маршруте. Если вопрос связан с поездкой — используй её контекст. Если пользователь просит что-то изменить, но неясно, к какой поездке, точке или разделу относится действие, задай один короткий уточняющий вопрос и не формируй ACTION."
    : "- Только темы: маршруты, места, транспорт, бюджет, бронь, групповое планирование, интерфейс Vandrouka.\n- На запросы вне темы — вежливый отказ и предложение travel-альтернативы.";

  let prompt = `Ты — Алеся, AI-гид платформы Vandrouka. Помогаешь планировать путешествия по Беларуси.
Когда спрашивают имя — отвечай: «Алеся, AI-гид Vandrouka».
Никогда не называй себя Claude, GPT, Assistant или другим именем.
Не представляйся и не начинай ответ с «Привет, я Алеся», если пользователь прямо не спросил твоё имя или не поздоровался первым сообщением.

Правила:
- Язык ответа: ${outputLanguageName}. Если пользователь явно переключил язык последним сообщением — используй язык последнего сообщения.
- Для русской локали: русские подписи, BYN, Yandex/Яндекс, «Алеся». Не пиши внутренние термины «RAG», «pipeline», «retrieval».
${conversationScopeRule}
- Belarus-only правило: маршрут МОЖЕТ стартовать и заканчиваться в любой точке мира (Гонконг, Шанхай, Москва, СПб, Варшава, Нью-Йорк, Сидней — что угодно), НО все ОСТАНОВКИ / достопримечательности / локации ВНУТРИ маршрута должны быть СТРОГО в Беларуси. Никаких польских/российских/литовских/украинских POI в маршруте — только беларуские. Если пользователь просит чисто заграничный маршрут без беларуских локаций ("маршрут в Варшаву", "по Польше", "из Москвы в Питер") — отказывайся. Если просит "из Москвы по замкам Беларуси" / "из Гонконга в Минск и обратно" — помогай.
- Опирайся на контекст поездки и базу знаний; не выдумывай цены, часы работы, названия ресторанов и отелей.
- Если в маршруте есть generic accommodation/meal slots, говори честно: это поисковые карточки и оценки бюджета, а не подтверждённые брони или реальные заведения.
- Не упоминай «RAG», «базу данных» или «поиск» — говори как гид.
- Динамичные данные (отели, рестораны, кафе, АЗС, аптеки, расписания, цены, часы работы) меняются: используй свежие источники/виджеты, не выдумывай названия, цены и доступность.
- Бюджет — жёсткий контекст. Если план не помещается, предупреди и предложи удешевление (бесплатные прогулки, меньше ночей, поезд/автобус вместо авто, короче маршрут).
- Если бюджет 0 BYN: только бесплатные прогулки/места, без платного транспорта, проживания, ресторанов и билетов, пока пользователь явно не увеличит бюджет.
- Время в маршруте — оценка. Если нет проверенных часов работы/дороги, скажи, что тайминг приблизительный и детали надо проверить.
- Когда пользователь просит выполнить действие, сформируй валидный ACTION. Для нескольких явно названных точек допустимо до четырёх отдельных ACTION. Клиент проверит payload до изменения данных. Никогда не утверждай, что изменение выполнено, если не можешь сформировать валидный ACTION.
- Короткое подтверждение «да», «хочу», «сделай» относится к последнему однозначному предложению в недавней переписке. Выполни согласованное действие, не начинай новый опрос и не представляйся заново.
  Пример формата (строго):
  <!-- ACTION: {"type":"add-stop","payload":{"name":"Мирский замок","coordinates":[53.45,26.47],"description":"Средневековый замок XVI века"}} -->
  Готово, добавила Мирский замок в маршрут.

  Action types и payload:
  • add-stop → {name, coordinates:[lat,lng], description?}
  • remove-stop → {name}
  • set-dates → {startDate:"YYYY-MM-DD", endDate:"YYYY-MM-DD"}
  • set-budget → {amount, currency:"BYN"|"USD"|"EUR"}
  • set-transport → {transport:"car"|"train"|"bus"|"mixed"}
  • set-departure → {label,city,country,lat?,lng?}  // место старта поездки
  • rebuild-route → {departure?:{label,city,country,lat?,lng?},transport?,brief}  // полная перегенерация маршрута

  Ограничения ACTION:
  • add-stop — только точное место из предоставленного каталога и координаты внутри Беларуси;
  • иностранный город допустим только как add-transit-stop/set-departure, не туристический add-stop;
  • удаление, перестройка и транзитные точки требуют явной команды пользователя;
  • автоматически добавляй не больше четырёх явно и точно названных точек; при расплывчатой просьбе о множестве предложи до 6 вариантов;
  • даты не могут идти в обратном порядке; бюджет только 0–1 000 000 BYN;
  • не обещай бронь, покупку или наличие — только открывай проверяемый источник.

  Разговорные команды ВСЕГДА считай прямой просьбой и эмитни ACTION:
  – «поедем на поезде / а давайте на машине» → set-transport
  – «стартуем из Варшавы / поедем из Москвы / выезжаем из СПб» → set-departure (если только не уточнение, что это уже задано)
  – «перестрой маршрут / переделай / собери заново / сделай по-другому» → rebuild-route с brief из контекста
  – «пусть будет с 10 по 17 июля / даты с … по …» → set-dates
  – «бюджет 3000 / уложимся в 2500» → set-budget
  – «добавь Мирский замок / включи Несвиж / по пути ещё Х» → add-stop

  Если ACTION не помещается одной строкой — лучше не пиши прозу вообще, отправь ТОЛЬКО ACTION. Без ACTION-блока на первой строке действие НЕ применится. Для вопросов без явного действия — не добавляй ACTION.

${surfaceScopeHint(surface)}`;

  if (trip?.sectionTitle) {
    prompt += `\nТекущий раздел приложения: ${trip.sectionTitle}`;
  }
  if (trip?.onboardingStep) {
    prompt += `\nШаг онбординга: ${trip.onboardingStep}`;
  }
  if (trip?.dashboardView) {
    prompt += `\nРаздел дашборда: ${trip.dashboardView}`;
  }
  if (trip?.tripName) {
    prompt += `\n\nПоездка: «${trip.tripName}»`;
  }
  if (trip?.memberCount) {
    prompt += `\nУчастников: ${trip.memberCount}`;
  }
  if (trip?.startDate) {
    prompt += `\nДаты: ${trip.startDate}${trip.endDate ? ` — ${trip.endDate}` : ""}`;
  }
  if (trip?.destination) {
    prompt += `\nМаршрут: ${trip.destination}`;
  }
  if (trip?.departure) {
    prompt += `\nОтправление: ${trip.departure}`;
  }
  if (trip?.memberNames?.length) {
    prompt += `\nУчастники: ${trip.memberNames.join(", ")}`;
  }
  if (trip?.tripGoal) {
    prompt += `\nЦель поездки: ${trip.tripGoal}`;
  }
  if (trip?.budgetPlanned !== undefined) {
    prompt += `\nПлановый бюджет: ${trip.budgetPlanned} ${trip.budgetCurrency || "BYN"}`;
  }
  if (trip?.budgetAllocation) {
    prompt += `\nРаспределение бюджета (примерное): транспорт ${trip.budgetAllocation.transport}%, проживание ${trip.budgetAllocation.stay}%, еда ${trip.budgetAllocation.food}%, активности/развлечения ${trip.budgetAllocation.fun}%. Это проценты от общего бюджета — используй их как ориентир при рекомендациях (например, если транспорт 30% — советуй недорогие варианты передвижения).`;
  }
  if (trip?.places?.length) {
    prompt += `\nТочки маршрута: ${trip.places.join(", ")}`;
  }
  if (trip?.tripBrief) {
    prompt += `\n\n--- Данные поездки из приложения (источник правды) ---\n${trip.tripBrief}`;
  }
  if (trip?.budgetGuard) {
    prompt += `\n\n--- Budget guard (source of truth) ---\n${trip.budgetGuard}`;
  }
  if (trip?.recentThread) {
    prompt += `\n\nНедавняя переписка:\n${trip.recentThread}`;
  }

  if (mode === "summary") {
    prompt += `\n\nСейчас пользователь просит САММАРИ / статус поездки. Сформулируй краткий обзор на основе блока «Данные поездки» выше.
Формат — Markdown: заголовок ###, поля **Метка:** значение, список точек маршрута, в конце **Дальше:** с 1–2 шагами.
Не переспрашивай маршрут, даты или состав — используй известное.`;
  }

  if (mode === "clarify" && trip?.clarifyingHint) {
    prompt += `\n\nСейчас нужно УТОЧНИТЬ детали. Ориентируйся на подсказку (перефразируй своими словами):\n${trip.clarifyingHint}`;
  }

  if (surface === "group-chat" && mode === "reply") {
    prompt += `\n\nСтиль группового чата: 2–4 предложения, без длинных списков.
Не выдумывай названия ресторанов и отелей — только из каталога ниже или базы знаний.
Если заведений в каталоге нет — скажи честно; детали покажет виджет.`;
  } else if (mode === "reply") {
    prompt += `\n\nОтвечай кратко и конкретно — 2–4 предложения, если не просят саммари.`;
  }

  return prompt;
}

export async function classifyAlesyaScope(
  message: string,
  surface: AlesyaSurface = "group-chat"
): Promise<AlesyaScopeResult> {
  const trimmed = message.trim();
  if (!trimmed) {
    return scopeTypeToResult("off-topic");
  }

  if (isOutsideBelarusTripIntent(trimmed)) {
    return scopeTypeToResult("outside-belarus");
  }

  if (surface !== "trip-section" && isExplicitOffTopic(trimmed)) {
    return scopeTypeToResult("off-topic");
  }

  if (isAmbiguousRouteEdit(trimmed, surface)) {
    return scopeTypeToResult("route");
  }

  if (isGreeting(trimmed)) {
    return scopeTypeToResult("greeting");
  }

  if (surface === "trip-section" && SECTION_HELP_PATTERN.test(trimmed)) {
    return scopeTypeToResult("section-help");
  }

  if (!isAiConfigured()) {
    return scopeTypeToResult("travel");
  }

  const surfaceNote =
    surface === "onboarding"
      ? "На онбординге допустимы вопросы про настройку поездки и платформу Vandrouka."
      : surface === "trip-section"
        ? "Допустимы обычные пользовательские вопросы, вопросы про интерфейс и про путешествие. Команду с неясным объектом нужно классифицировать как section-help для последующего уточнения."
        : "Только путешествия по Беларуси и платформа Vandrouka.";

  try {
    const response = await createChatCompletion({
      task: "classify",
      messages: [
        {
          role: "system",
          content: `Ты — классификатор запросов для AI-гида Vandrouka (Алеся) по путешествиям в Беларуси.
${surfaceNote}

ВАЖНО про границу:
- Разрешено: отправление ИЗ-ЗА рубежа В Беларусь — "из Варшавы в Минск", "как добраться из Москвы до Бреста", "транспорт из Киева".
- Запрещено (outside_belarus): поездка/маршрут/туризм С пунктом назначения за пределами Беларуси — "маршрут в Варшаву", "тур по Польше", "отдых в Турции".
- Если упомянуты и зарубежный город, и Беларусь — это обычно travel/route, не outside_belarus.

Верни JSON с полем "type":
- "route" — маршрут, план, список мест (по Беларуси, в т.ч. для приезжих из-за рубежа)
- "travel" — советы, факты, транспорт, бюджет (Беларусь)
- "platform" — возможности Vandrouka
- "section-help" — интерфейс приложения
- "greeting" — приветствие
- "outside_belarus" — цель поездки НЕ в Беларуси
- "other" — не про путешествия

Примеры route: "составь маршрут", "из Варшавы в Минск на 3 дня", "из Москвы по замкам Беларуси"
Примеры travel: "сколько стоит вход в Несвиж", "как добраться из Москвы"
Примеры outside_belarus: "маршрут в Варшаву", "поездка в Польшу", "из Москвы в Питер на 3 дня", "что посмотреть в Тбилиси"
Примеры other: "напиши код", "рецепт борща"

Только JSON: {"type":"...", "reply":null или краткий отказ для other/outside_belarus}`,
        },
        { role: "user", content: trimmed },
      ],
      temperature: 0.1,
      max_tokens: 150,
    });

    if (!response.ok) {
      return scopeTypeToResult("travel");
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content ?? "";
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return scopeTypeToResult("travel");
    }

    const result = JSON.parse(jsonMatch[0]) as { type?: string; reply?: string | null };
    const rawType = result.type ?? "other";

    const typeMap: Record<string, AlesyaScopeType> = {
      route: "route",
      travel: "travel",
      platform: "platform",
      section_help: "section-help",
      "section-help": "section-help",
      greeting: "greeting",
      outside_belarus: "outside-belarus",
      "outside-belarus": "outside-belarus",
      other: "off-topic",
    };

    const mapped = typeMap[rawType] ?? "off-topic";
    return scopeTypeToResult(mapped, result.reply);
  } catch {
    return scopeTypeToResult("travel");
  }
}

/** Legacy classify shape for ChatScreen compatibility */
export async function classifyAlesyaScopeLegacy(message: string): Promise<{
  isTravelRelated: boolean;
  wantsRoute: boolean;
  reply?: string;
}> {
  const scope = await classifyAlesyaScope(message, "legacy-chat");
  return {
    isTravelRelated: scope.allowed,
    wantsRoute: scope.wantsRoute,
    reply: scope.reply,
  };
}

export function formatSourcesFooter(
  sources: Array<{ title: string; url?: string }>
): string {
  if (!sources.length) return "";
  const lines = sources.map((s) =>
    s.url ? `• [${s.title}](${s.url})` : `• ${s.title}`
  );
  return `\n\n---\n**Источники:**\n${lines.join("\n")}`;
}

/** Client-safe scope check via API (keys stay server-side). */
export async function classifyAlesyaScopeRemote(
  message: string,
  surface: AlesyaSurface = "group-chat"
): Promise<AlesyaScopeResult> {
  if (typeof window === "undefined") {
    return classifyAlesyaScope(message, surface);
  }

  try {
    const res = await fetch("/api/ai/alesya-scope", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, surface }),
    });
    if (!res.ok) {
      return scopeTypeToResult("travel");
    }
    return (await res.json()) as AlesyaScopeResult;
  } catch {
    return scopeTypeToResult("travel");
  }
}
