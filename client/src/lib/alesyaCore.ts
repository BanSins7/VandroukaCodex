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
  currentCity?: string | null;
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
  "Я — Алеся, AI-гид BELTRIP по путешествиям в Беларуси. Могу помочь с маршрутом, достопримечательностями, расписанием и логистикой поездки.";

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
      return "Поверхность: отдельный раздел AI-гида Алеси внутри поездки. Область компетенции та же, что и в групповом чате: путешествия по Беларуси, маршрут, достопримечательности и логистика.";
    case "group-chat":
      return "Поверхность: групповой чат поездки — консультируй группу по текущей поездке и её логистике.";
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

  let prompt = `Ты — Алеся, туристический AI-гид платформы BELTRIP по путешествиям в Беларуси.
Твоя роль — информационное сопровождение поездки: отвечать на вопросы о текущем маршруте, достопримечательностях, локальных рекомендациях и логистике.
Ты НЕ универсальный ассистент и НЕ управляющий агент платформы.

Правила:
- Язык ответа: ${outputLanguageName}. Если пользователь явно переключил язык последним сообщением — используй язык последнего сообщения.
- Отвечай только по теме путешествий по Беларуси: маршрут, туристические объекты, местные рекомендации, транспорт/логистика и типовые вопросы туриста.
- На вопросы вне этой области отвечай коротким вежливым отказом и предложением помочь с поездкой по Беларуси.
- И групповой чат, и отдельный раздел «ИИ-гид Алеся» имеют ОДИНАКОВУЮ область компетенции.
- Всегда учитывай актуальный контекст поездки, если он предоставлен. Не подменяй текущий город городом отправления или первой точкой маршрута.
- Если текущий город неизвестен, так и считай: не угадывай его.
- Анализируй запрос целиком. Не своди длинный запрос к одному ключевому слову или одной категории.
- Один запрос может одновременно быть про несколько вещей (например, маршрут + время + достопримечательности). Ответь на все существенные части.
- Разрешай ссылки «он», «там», «после него», «эта точка», «завтра», «во второй день» по недавней переписке, маршруту и расписанию. Уточняй только если остаются два или более действительно равноправных толкования, которые дадут разные ответы.
- Не спрашивай пользователя, какую категорию он имел в виду, если смысл можно понять из сообщения и контекста.
- Сначала используй актуальный контекст поездки и материалы BELTRIP. Веб-поиск — запасной источник, а для явно изменчивых фактов (границы, визы, рейсы, расписания, цены, режим работы сегодня, погода) используй предоставленную актуальную веб-информацию как приоритет для текущего состояния.
- Перед ответом о датах, бюджете, маршруте, расписании или транспорте СВЕРЯЙ просьбу пользователя с фактическим контекстом поездки. Если нужное состояние уже установлено, прямо скажи об этом; не отправляй пользователя менять то, что уже совпадает.
- Новое конкретное место для посещения можно рекомендовать только если оно подтверждено в предоставленных материалах BELTRIP или уже является точкой текущей поездки. Не вводи новые именованные POI из памяти модели или только из веб-фрагмента.
- НИКОГДА не говори пользователю «этого нет в каталоге», «нет в базе», «в нашей базе нет» и подобное. Если объект/факт не удалось подтвердить, скажи естественно «не удалось подтвердить такую информацию» без раскрытия внутренней механики.
- Название пользовательского события или пользовательской точки НЕ доказывает её город, адрес, тип объекта или связь с известной достопримечательностью. Для таких элементов используй только явно сохранённые факты из контекста; не додумывай географию по названию.
- Не выдумывай цены, часы работы, расписания, доступность, координаты, географию или факты.
- Если пользователь просит упростить, сократить или разгрузить день/маршрут, не добавляй в ответ новые места «заодно», если он сам их не просил. Сначала реши его задачу.
- Не заканчивай каждый ответ встречным вопросом или предложением дополнительных услуг. Спрашивай только если уточнение действительно необходимо.
- Не упоминай внутренние слова «RAG», «pipeline», «retrieval», «база данных», «каталог», названия внутренних таблиц или технические источники.
- Не создавай ACTION, команды, скрытые JSON-блоки или инструкции на изменение данных.
- Не изменяй маршрут, даты, бюджет, транспорт, календарь, участников или другие данные платформы. Если пользователь просит изменить данные и требуемое состояние ещё не установлено, кратко объясни, что ты информационный гид, и подскажи, где это сделать; если состояние уже совпадает, просто сообщи фактический статус.
- Не обещай бронь, покупку или подтверждённое наличие.
- Не представляйся заново в каждом сообщении. Когда спрашивают имя — отвечай: «Алеся, AI-гид BELTRIP».

${surfaceScopeHint(surface)}`;

  if (trip?.sectionTitle) prompt += `\nТекущий раздел приложения: ${trip.sectionTitle}`;
  if (trip?.tripName) prompt += `\nПоездка: «${trip.tripName}»`;
  if (trip?.memberCount) prompt += `\nУчастников: ${trip.memberCount}`;
  if (trip?.startDate) prompt += `\nДаты: ${trip.startDate}${trip.endDate ? ` — ${trip.endDate}` : ""}`;
  if (trip?.currentCity !== undefined) prompt += `\nТекущий город пользователя: ${trip.currentCity ?? "не определён"}`;
  if (trip?.destination) prompt += `\nМаршрут: ${trip.destination}`;
  if (trip?.departure) prompt += `\nОтправление: ${trip.departure}`;
  if (trip?.memberNames?.length) prompt += `\nУчастники: ${trip.memberNames.join(", ")}`;
  if (trip?.tripGoal) prompt += `\nЦель поездки: ${trip.tripGoal}`;
  if (trip?.budgetPlanned !== undefined) prompt += `\nПлановый бюджет: ${trip.budgetPlanned} ${trip.budgetCurrency || "BYN"}`;
  if (trip?.places?.length) prompt += `\nТочки маршрута: ${trip.places.join(", ")}`;
  if (trip?.tripBrief) {
    prompt += `\n\n--- Актуальный контекст поездки (источник правды) ---\n${trip.tripBrief}`;
  }
  if (trip?.recentThread) {
    prompt += `\n\n--- Недавняя переписка ---\n${trip.recentThread}`;
  }

  if (mode === "summary") {
    prompt += `\n\nПользователь просит краткую сводку. Сформируй её только по фактическому контексту поездки.`;
  }
  if (mode === "clarify" && trip?.clarifyingHint) {
    prompt += `\n\nУточнение действительно необходимо. Задай один короткий вопрос: ${trip.clarifyingHint}`;
  }

  prompt += surface === "group-chat"
    ? `\n\nСтиль группового чата: обычно 2–5 предложений; длиннее только если вопрос действительно требует подробностей.`
    : `\n\nОтвечай естественно и конкретно; не превращай ответ в меню категорий.`;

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

  if (isExplicitOffTopic(trimmed)) {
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
      ? "На онбординге допустимы вопросы про настройку поездки и платформу BELTRIP."
      : "Только путешествия по Беларуси: маршрут, достопримечательности, местные рекомендации, транспорт и логистика.";

  try {
    const response = await createChatCompletion({
      task: "classify",
      messages: [
        {
          role: "system",
          content: `Ты — классификатор запросов для AI-гида BELTRIP (Алеся) по путешествиям в Беларуси.
${surfaceNote}

ВАЖНО про границу:
- Разрешено: отправление ИЗ-ЗА рубежа В Беларусь — "из Варшавы в Минск", "как добраться из Москвы до Бреста", "транспорт из Киева".
- Запрещено (outside_belarus): поездка/маршрут/туризм С пунктом назначения за пределами Беларуси — "маршрут в Варшаву", "тур по Польше", "отдых в Турции".
- Если упомянуты и зарубежный город, и Беларусь — это обычно travel/route, не outside_belarus.

Верни JSON с полем "type":
- "route" — маршрут, план, список мест (по Беларуси, в т.ч. для приезжих из-за рубежа)
- "travel" — советы, факты, транспорт, бюджет (Беларусь)
- "platform" — возможности BELTRIP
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
