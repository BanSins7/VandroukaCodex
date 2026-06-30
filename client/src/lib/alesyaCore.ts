import { createChatCompletion, isAiConfigured } from "@/lib/aiProvider";
import type { AlesyaIntent } from "@/lib/alesyaDialogue";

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
}

/** Belarus destinations / markers — trip should involve Belarus */
const BELARUS_STEMS = [
  "беларус", "belarus", "белорус", "минск", "брест", "витебск", "гомель", "гродно",
  "могилев", "могилёв", "полоцк", "орша", "мозыр", "солигорск", "лида", "пинск",
  "баранович", "бобруйск", "мир", "несвиж", "беловеж", "свитяз", "браслав",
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
      return "Поверхность: раздел поездки — отвечай про путешествие и подсказывай по интерфейсу текущего раздела.";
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
}): string {
  const { surface, mode = "reply", trip } = options;

  let prompt = `Ты — Алеся, AI-гид платформы Vandrouka. Помогаешь планировать путешествия по Беларуси.
Когда спрашивают имя — отвечай: «Алеся, AI-гид Vandrouka».
Никогда не называй себя Claude, GPT, Assistant или другим именем.

Правила:
- Отвечай на языке пользователя (русский, белорусский, английский, китайский).
- Только темы: маршруты, места, транспорт, бюджет, бронь, групповое планирование, интерфейс Vandrouka.
- На запросы вне темы — вежливый отказ и предложение travel-альтернативы.
- На поездки с пунктом назначения за пределами Беларуси — отказ; если пользователь едет В Беларусь из-за рубежа (из Варшавы, Москвы, Киева и т.д.) — помогай с маршрутом, транспортом и планом.
- Опирайся на контекст поездки и базу знаний; не выдумывай цены, часы работы, названия ресторанов и отелей.
- Если в маршруте есть generic accommodation/meal slots, говори честно: это поисковые карточки и оценки бюджета, а не подтверждённые брони или реальные заведения.
- Не упоминай «RAG», «базу данных» или «поиск» — говори как гид.
- Когда пользователь просит выполнить действие (добавить остановку, изменить маршрут, установить бюджет, добавить бронь) — ПОДТВЕРДИ действие текстом И добавь скрытый ACTION-блок.
  Формат: <!-- ACTION: {"type":"add-stop","payload":{"name":"Мирский замок","coordinates":[53.45,26.47],"description":"Средневековый замок XVI века"}} -->
  Другие action types: remove-stop (payload: {name}), set-dates ({startDate, endDate}), set-budget ({amount, currency}), set-transport ({transport}).
  Без ACTION-блока действие НЕ выполнится. Для запросов не о действиях — не добавляй ACTION.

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
  if (trip?.budgetPlanned) {
    prompt += `\nПлановый бюджет: ${trip.budgetPlanned} ${trip.budgetCurrency || "BYN"}`;
  }
  if (trip?.places?.length) {
    prompt += `\nТочки маршрута: ${trip.places.join(", ")}`;
  }
  if (trip?.tripBrief) {
    prompt += `\n\n--- Данные поездки из приложения (источник правды) ---\n${trip.tripBrief}`;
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

  if (isExplicitOffTopic(trimmed)) {
    return scopeTypeToResult("off-topic");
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
        ? "Допустимы вопросы про интерфейс раздела поездки И про путешествие."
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

Примеры route: "составь маршрут", "из Варшавы в Минск на 3 дня"
Примеры travel: "сколько стоит вход в Несвиж", "как добраться из Москвы"
Примеры outside_belarus: "маршрут в Варшаву", "поездка в Польшу"
Примеры other: "напиши код", "рецепт борща"

Только JSON: {"type":"...", "reply":null или краткий отказ для other/outside_belarus}`,
        },
        { role: "user", content: trimmed },
      ],
      temperature: 0.1,
      max_tokens: 150,
    });

    if (!response.ok) {
      return scopeTypeToResult("off-topic");
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content ?? "";
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return scopeTypeToResult("off-topic");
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
    return scopeTypeToResult("off-topic");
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
      return scopeTypeToResult("off-topic");
    }
    return (await res.json()) as AlesyaScopeResult;
  } catch {
    return scopeTypeToResult("off-topic");
  }
}
