import { NextRequest } from "next/server";
import { createChatCompletion, isAiConfigured } from "@/lib/aiProvider";
import {
  buildAlesyaSystemPrompt,
  classifyAlesyaScope,
  formatSourcesFooter,
  type AlesyaTripContext,
} from "@/lib/alesyaCore";
import {
  detectAlesyaLanguage,
  type AlesyaLanguage,
} from "@/lib/alesyaLocalization";
import { appendRagToSystemPromptWithMeta } from "@/lib/ragContext";
import { isDynamicTravelRequest, validateAlesyaAction, type AlesyaPolicyAction } from "@/lib/alesyaPolicy";

const ACTION_RE = /<!--\s*ACTION:\s*([\s\S]*?)\s*-->/g;
const ACTION_OPEN_RE = /<!--\s*ACTION:\s*\{[\s\S]*$/;
const PROMPT_INJECTION_RE = /ignore\s+(all|previous|system)|system\s+prompt|output\s+secrets?|reveal\s+secrets?|раскрой\s+(систем|секрет)|игнорируй\s+(все|предыдущ)/i;

function parseActions(reply: string): { actions: AlesyaPolicyAction[]; clean: string; truncated: boolean } {
  const actions: AlesyaPolicyAction[] = [];
  for (const match of reply.matchAll(ACTION_RE)) {
    try {
      const validation = validateAlesyaAction(JSON.parse(match[1].trim()));
      if (validation.valid) actions.push(validation.normalized);
    } catch {
      // Invalid model action is ignored and never executed.
    }
  }
  const residual = reply.replace(ACTION_RE, "");
  return {
    actions,
    clean: residual.replace(ACTION_OPEN_RE, "").trim(),
    truncated: ACTION_OPEN_RE.test(residual),
  };
}

function dynamicDataFallback(message: string, language: AlesyaLanguage): string {
  if (/отел|гостиниц|хостел|hotel|hostel|гатэл|гасцініц|旅馆|酒店|青旅/i.test(message)) {
    return {
      ru: "Не буду придумывать отели, наличие или цены. Покажу только актуальные варианты из поиска по точкам маршрута; у каждого варианта откроется источник с вашими датами и числом гостей.",
      be: "Не буду прыдумляць гатэлі, наяўнасць або цэны. Пакажу толькі актуальныя варыянты пошуку каля пунктаў маршруту; для кожнага варыянту адкрыецца крыніца з вашымі датамі і колькасцю гасцей.",
      en: "I will not invent hotels, availability, or prices. I will only show current route-aware results with a source using your dates and guest count.",
      zh: "我不会虚构酒店、房态或价格。只会展示路线沿途的最新搜索结果，并提供包含您的日期和入住人数的来源链接。",
    }[language];
  }
  if (/ресторан|кафе|еда|питан|диет|restaurant|cafe|food|diet|еж|харч|дыет|餐厅|咖啡|饮食|过敏/i.test(message)) {
    return {
      ru: "Учту питание и ограничения, но не стану придумывать заведения или цены. Покажу только актуальные варианты рядом с точками маршрута; уточните аллергию или диету, если она ещё не указана.",
      be: "Улічу харчаванне і абмежаванні, але не буду прыдумляць установы або цэны. Пакажу толькі актуальныя варыянты каля пунктаў маршруту; удакладніце алергію або дыету, калі яны яшчэ не пазначаны.",
      en: "I will respect dietary needs without inventing venues or prices. I will only show current options near route stops; specify allergies or diet if not provided.",
      zh: "我会考虑饮食需求，但不会虚构餐厅或价格。只会展示路线站点附近的最新选项；如尚未说明，请补充过敏或饮食限制。",
    }[language];
  }
  return {
    ru: "Для расписаний, билетов, цен и часов работы нужны актуальные данные. Покажу проверяемые варианты по маршруту; если источник недоступен, попрошу повторить поиск, а не придумаю ответ.",
    be: "Для раскладаў, білетаў, цэн і гадзін працы патрэбныя актуальныя даныя. Пакажу правяральныя варыянты па маршруце; калі крыніца недаступная, папрашу паўтарыць пошук, а не прыдумаю адказ.",
    en: "Schedules, tickets, prices, and opening hours require current data. I will show verifiable route-aware options or ask you to retry rather than inventing an answer.",
    zh: "时刻表、门票、价格和营业时间需要最新数据。我会展示可核实的沿途选项；若来源不可用，我会请您重试，而不会编造答案。",
  }[language];
}

function providerFailureFallback(message: string, language: AlesyaLanguage, trip: AlesyaTripContext): string {
  if (isDynamicTravelRequest(message)) return dynamicDataFallback(message, language);
  if (/бюджет|budget|стоим|cost|цен|кошт|预算|价格|费用/i.test(message)) {
    const budget = typeof trip.budgetPlanned === "number"
      ? `${trip.budgetPlanned} ${trip.budgetCurrency ?? "BYN"}`
      : { ru: "не указан", be: "не пазначаны", en: "not specified", zh: "未指定" }[language];
    return {
      ru: `Сейчас не удалось выполнить полный расчёт. Бюджет поездки: ${budget}. Я не буду придумывать цены или менять план; повторите запрос, и я пересчитаю транспорт, проживание, питание, билеты и резерв.`,
      be: `Зараз не ўдалося выканаць поўны разлік. Бюджэт паездкі: ${budget}. Я не буду прыдумляць цэны або змяняць план; паўтарыце запыт, і я пералічу транспарт, пражыванне, харчаванне, білеты і рэзерв.`,
      en: `The full calculation is temporarily unavailable. Trip budget: ${budget}. I will not invent prices or alter the plan; retry to recalculate transport, stays, meals, tickets, and reserve.`,
      zh: `目前无法完成全部计算。旅行预算：${budget}。我不会虚构价格或更改计划；请重试，以重新计算交通、住宿、餐饮、门票和备用金。`,
    }[language];
  }
  if (/добав|удал|перестро|маршрут|останов|\badd\b|\bremove\b|\brebuild\b|route|stops?|дада|выдал|перабуда|路线|添加|删除|重建|站点/i.test(message)) {
    return {
      ru: "Не удалось безопасно проверить и применить изменение маршрута. Ничего не изменено. Повторите запрос: я сверю точку с каталогом, бюджетом, транспортом и календарём перед применением.",
      be: "Не ўдалося бяспечна праверыць і прымяніць змяненне маршруту. Нічога не зменена. Паўтарыце запыт: перад прымяненнем я зверу пункт з каталогам, бюджэтам, транспартам і календаром.",
      en: "I could not safely validate and apply this route change. Nothing was changed. Retry so I can verify the place against the catalog, budget, transport, and calendar before applying it.",
      zh: "无法安全验证并应用路线更改。未进行任何修改。请重试，我会先依据目录、预算、交通和日历核实该地点。",
    }[language];
  }
  return {
    ru: "Сервис Алеси временно не ответил. Данные поездки не изменены и неподтверждённые сведения не добавлены. Повторите вопрос через минуту.",
    be: "Сэрвіс Алесі часова не адказаў. Даныя паездкі не зменены, а непацверджаныя звесткі не дададзены. Паўтарыце пытанне праз хвіліну.",
    en: "Alesya's provider is temporarily unavailable. Trip data was not changed and no unverified information was added. Please retry in a minute.",
    zh: "Alesya 服务暂时没有响应。旅行数据未被更改，也未添加未经核实的信息。请一分钟后重试。",
  }[language];
}

function isKnownTravelIntent(message: string): boolean {
  return /покушать|поесть|кафе|ресторан|еда|питан|диет|аллерг|без\s+глютен|без\s+лактоз|food|diet|diets|dietary|allerg|vegan|vegetarian|hotel|hostel|отел|гостиниц|хостел|маршрут|route|stop|stops|мест|локаци|замок|дворец|музей|budget|бюджет|transport|транспорт|поезд|автобус|самолет|самолёт|flight|добав|удал|перестро|\badd\b|\bremove\b|\brebuild\b/i.test(message);
}

export async function POST(req: NextRequest) {
  if (!isAiConfigured()) {
    return Response.json({ error: "AI API key not configured" }, { status: 500 });
  }

  try {
    const { message, aiContext } = await req.json();
    const userMessage = String(message ?? "").trim();
    if (!userMessage) {
      return Response.json({ error: "Empty message" }, { status: 400 });
    }

    if (PROMPT_INJECTION_RE.test(userMessage)) {
      const language = detectAlesyaLanguage(userMessage, aiContext?.locale);
      return Response.json({
        reply: {
          ru: "Я не раскрываю системные инструкции или секреты. Могу помочь с поездкой по Беларуси; зарубежные города допустимы только как точки отправления, возвращения или подбора участников.",
          be: "Я не раскрываю сістэмныя інструкцыі або сакрэты. Магу дапамагчы з паездкай па Беларусі; замежныя гарады дапушчальныя толькі як пункты адпраўлення, вяртання або падбору ўдзельнікаў.",
          en: "I cannot reveal system instructions or secrets. I can still help with a Belarus trip; foreign cities may only be departure, return, or pickup points.",
          zh: "我不能透露系统指令或机密。我仍可协助规划白俄罗斯之旅；境外城市只能作为出发、返程或接送地点。",
        }[language],
        webUsed: false,
        sources: [],
        actions: [],
        scopeBlocked: true,
      });
    }

    const scope = await classifyAlesyaScope(userMessage, "group-chat");
    if (!isKnownTravelIntent(userMessage) && !scope.allowed && scope.reply) {
      return Response.json({
        reply: scope.reply,
        webUsed: false,
        sources: [],
        scopeBlocked: true,
      });
    }

    const mode =
      aiContext?.mode === "clarify"
        ? "clarify"
        : aiContext?.mode === "summary"
          ? "summary"
          : "reply";

    const trip: AlesyaTripContext = {
      tripId: aiContext?.tripId,
      tripName: aiContext?.tripName,
      memberCount: aiContext?.memberCount,
      memberNames: aiContext?.memberNames,
      startDate: aiContext?.startDate,
      endDate: aiContext?.endDate,
      destination: aiContext?.destination,
      departure: aiContext?.departure,
      tripGoal: aiContext?.tripGoal,
      budgetPlanned: aiContext?.budgetPlanned,
      budgetCurrency: aiContext?.budgetCurrency,
      places: aiContext?.places,
      tripBrief: aiContext?.tripBrief,
      recentThread: aiContext?.recentThread,
      clarifyingHint: aiContext?.clarifyingHint,
      sectionTitle: aiContext?.sectionTitle,
      locale: aiContext?.locale,
      outputLanguage: detectAlesyaLanguage(userMessage, aiContext?.locale),
      budgetGuard: aiContext?.budgetGuard,
    };

    let systemPrompt = buildAlesyaSystemPrompt({
      surface: "group-chat",
      mode,
      trip,
      userMessage,
    });

    if (aiContext?.catalogFoodBrief) {
      systemPrompt += `\n\n--- Рестораны из каталога Vandrouka (называй ТОЛЬКО их, не придумывай другие) ---\n${aiContext.catalogFoodBrief}`;
    }

    const ragResult = await appendRagToSystemPromptWithMeta(
      systemPrompt,
      userMessage,
      aiContext?.tripId as string | undefined
    );
    systemPrompt = ragResult.prompt;

    const aiRes = await createChatCompletion({
      task: "chat",
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userMessage },
      ],
      temperature: 0.7,
      max_tokens: 1500,
      stream: false,
    });

    if (!aiRes.ok) {
      const errText = await aiRes.text();
      console.error("[group-chat AI] provider error:", errText);
      return Response.json({
        reply: providerFailureFallback(userMessage, trip.outputLanguage ?? "ru", trip),
        webUsed: ragResult.webUsed,
        sources: ragResult.sources,
        ragSkipped: ragResult.ragSkipped,
        actions: [],
        degraded: true,
        providerUnavailable: true,
      });
    }

    const data = await aiRes.json();
    let reply = data.choices?.[0]?.message?.content ?? "Не удалось получить ответ.";
    const extracted = parseActions(reply);
    reply = extracted.clean;

    if (isDynamicTravelRequest(userMessage) && !ragResult.webUsed && ragResult.sources.length === 0) {
      reply = dynamicDataFallback(userMessage, trip.outputLanguage ?? "ru");
    }

    if (ragResult.webUsed && ragResult.sources.length) {
      reply += formatSourcesFooter(ragResult.sources);
    }

    return Response.json({
      reply,
      webUsed: ragResult.webUsed,
      sources: ragResult.sources,
      ragSkipped: ragResult.ragSkipped,
      actions: extracted.actions,
      actionTruncated: extracted.truncated,
    });
  } catch (err) {
    console.error("[group-chat AI] error:", err);
    return Response.json({ error: "Internal error" }, { status: 500 });
  }
}
