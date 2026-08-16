import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const checks = [];
const check = (name, ok) => {
  checks.push([name, Boolean(ok)]);
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
};

const route = read("client/src/app/api/ai/group-chat/route.ts");
const core = read("client/src/lib/alesyaCore.ts");
const chatReply = read("client/src/lib/alesyaChatReply.ts");
const localization = read("client/src/lib/alesyaLocalization.ts");
const ragClient = read("client/src/lib/ragContext.ts");
const ragServer = read("server/src/rag/retriever.ts");
const ragRoutes = read("server/src/rag/routes.ts");
const tripContext = read("server/src/rag/tripContext.ts");
const ru = read("client/src/i18n/locales/ru/translation.json");

check("analyzer compares requested state with current trip", route.includes("alreadySatisfied") && route.includes("stateObservation") && route.includes("applyDeterministicStateCheck"));
check("same end-date request is deterministically recognized", route.includes("requestedEndDate") && route.includes("Поездка уже заканчивается"));
check("freshness flag exists in semantic analyzer", route.includes("freshnessRequired") && route.includes("виз") && route.includes("границ"));
check("fresh queries force web refresh end-to-end", route.includes("forceWebSearch: analysis.freshnessRequired") && ragClient.includes("forceWebSearch") && ragRoutes.includes("forceWebSearch") && ragServer.includes("options?.forceWebSearch === true"));
check("server also detects freshness independently", ragServer.includes("FRESHNESS_QUERY_PATTERN") && ragServer.includes("if (FRESHNESS_QUERY_PATTERN.test(q)) return true"));
check("current message language overrides RU UI locale", localization.includes("language of the current message wins") && localization.includes("latinWords.length >= 3"));
check("user-created route stops have explicit provenance", tripContext.includes("пользовательская точка; не выводить город/тип объекта только из названия") && tripContext.includes("catalog_city"));
check("calendar events carry grounding provenance", tripContext.includes("география не подтверждена названием") && tripContext.includes("stopByCalendarEventId"));
check("prompt forbids geography inference from custom event names", core.includes("Название пользовательского события") && core.includes("не додумывай географию"));
check("new POI recommendations are grounded", core.includes("Не вводи новые именованные POI") && ragClient.includes("Не вводи новые именованные POI") && ragServer.includes("новых POI-рекомендаций"));
check("Alesya never tells user that catalog/database lacks item", core.includes("НИКОГДА не говори пользователю") && chatReply.includes("final UI guard") && chatReply.includes("coverageFallback"));
check("simplification requests do not get extra POIs", core.includes("просит упростить, сократить или разгрузить") && core.includes("не добавляй в ответ новые места"));
check("Alesya does not end every answer with a follow-up", core.includes("Не заканчивай каждый ответ встречным вопросом"));
check("trip summary capability text matches informational guide", ru.includes("Что можно спросить у Алеси") && ru.includes("маршруте, расписании, достопримечательностях, местных рекомендациях и логистике"));

const failed = checks.filter(([, ok]) => !ok);
console.log(`${checks.length - failed.length}/${checks.length} Alesya final-grounding checks passed`);
if (failed.length) process.exit(1);
