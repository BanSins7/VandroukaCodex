import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const checks = [];
const check = (name, ok) => {
  checks.push([name, Boolean(ok)]);
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
};

const groupRoute = read("client/src/app/api/ai/group-chat/route.ts");
const core = read("client/src/lib/alesyaCore.ts");
const chatReply = read("client/src/lib/alesyaChatReply.ts");
const dialogue = read("client/src/lib/alesyaDialogue.ts");
const dedicated = read("client/src/components/trip-workspace/TripAlesyaAssistant.tsx");
const groupChat = read("client/src/components/GroupChat.tsx");
const tripContext = read("server/src/rag/tripContext.ts");
const ragRoutes = read("server/src/rag/routes.ts");
const retriever = read("server/src/rag/retriever.ts");
const ragClient = read("client/src/lib/ragContext.ts");

check("pass 1 semantic analyzer exists", groupRoute.includes("async function analyzeRequest") && groupRoute.includes('task: "classify"'));
check("analyzer sees whole message + trip + recent dialogue", groupRoute.includes("ТЕКУЩЕЕ СООБЩЕНИЕ") && groupRoute.includes("АКТУАЛЬНЫЙ КОНТЕКСТ ПОЕЗДКИ") && groupRoute.includes("НЕДАВНЯЯ ПЕРЕПИСКА"));
check("semantic analyzer supports multi-intent and reference resolution", groupRoute.includes("secondaryIntents") && groupRoute.includes("resolvedReferences") && groupRoute.includes("retrievalQuery"));
check("category clarification is explicitly forbidden", groupRoute.includes("Не требуй выбрать категорию") && core.includes("Не спрашивай пользователя, какую категорию"));
check("RAG uses analyzer semantic query", groupRoute.includes("analysis.retrievalQuery || analysis.resolvedQuestion || userMessage"));
check("pass 2 chat answer exists", groupRoute.includes('task: "chat"') && groupRoute.includes("Внутренний семантический анализ запроса"));
check("strict runtime exposes no executable Alesya actions", groupRoute.includes("actions: []") && !groupRoute.includes("parseActions") && !groupRoute.includes("validateAlesyaActions"));
check("chat reply detached from legacy actions/live widgets", !chatReply.includes("alesyaActions") && !chatReply.includes("alesyaLiveServices") && !chatReply.includes("alesyaWidgetBuilder") && !chatReply.includes("alesyaPolicy") && !chatReply.includes("attachRouteWidgetIfReady"));
check("both UI surfaces use same strict endpoint", chatReply.includes('fetch("/api/ai/group-chat"') && chatReply.includes('"trip-section"'));
check("dedicated trip guide no longer truncates conversation to ten total", !dedicated.includes(".slice(-10)") && dedicated.includes("currentUserId"));
check("group chat passes requesting user id for live city", groupChat.includes("currentUserId") && dialogue.includes("trip.liveLocations") && dialogue.includes("currentLat"));
check("server trip context includes current city", tripContext.includes("Текущий город пользователя") && tripContext.includes("geocodeReverse"));
check("server trip context includes actual calendar schedule", tripContext.includes("FROM calendar_events") && tripContext.includes("Расписание активностей"));
check("service-auth trip-context snapshot endpoint exists", ragRoutes.includes('ragRouter.post("/trip-context"') && ragRoutes.includes("requireServiceAuth"));
check("web is fallback after internal score", retriever.indexOf("bestScore(kbHits) >= WEB_SCORE_THRESHOLD") < retriever.indexOf("FACTUAL_QUERY_PATTERN.test(q)"));
check("strict Alesya disables live transport-provider enrichment", groupRoute.includes("allowLiveTransport: false") && retriever.includes("options?.allowLiveTransport !== false"));
check("RAG does not force clarification when facts are missing", ragClient.includes("нехватке подтверждённой информации") && !ragClient.includes("Если данных недостаточно — честно скажи и задай 1 уточняющий вопрос"));
check("strict prompt declares informational-only guide", core.includes("Ты НЕ универсальный ассистент и НЕ управляющий агент платформы") && core.includes("Не изменяй маршрут, даты, бюджет, транспорт, календарь"));
check("trip-section has same travel scope", core.includes("Область компетенции та же, что и в групповом чате"));

const failed = checks.filter(([, ok]) => !ok);
console.log(`${checks.length - failed.length}/${checks.length} Alesya strict-TZ checks passed`);
if (failed.length) process.exit(1);
