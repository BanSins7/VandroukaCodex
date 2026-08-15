import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
let passed = 0;
let failed = 0;
function check(name, ok) {
  if (ok) { console.log(`PASS ${name}`); passed += 1; }
  else { console.error(`FAIL ${name}`); failed += 1; }
}

const index = read("server/src/index.ts");
const transport = read("server/src/routes/transport.ts");
const transportContext = read("server/src/rag/transportContext.ts");
const mapApi = read("client/src/lib/mapApi.ts");
const onboarding = read("client/src/lib/onboardingTransportLinks.ts");
const budgetRoute = read("server/src/trips/routes/budget.ts");
const budgetView = read("client/src/components/trip-workspace/TripBudgetView.tsx");
const aiProvider = read("client/src/lib/aiProvider.ts");
const groupChat = read("client/src/hooks/useGroupChat.ts");

check("notifications endpoint mounted", index.includes('app.use("/api/notifications", notificationsRouter)'));
check("transport endpoint mounted", index.includes('app.use("/api/transport", transportRouter)'));
check("transport route exists", transport.includes('transportRouter.get("/yandex/route"'));
check("transport uses settlement city code", transportContext.includes("settlement.codes?.yandex"));
check("map transport uses canonical backend", mapApi.includes('getPublicApiBase()}/transport/yandex/route'));
check("planner transport uses canonical backend", onboarding.includes('getPublicApiBase()}/transport/yandex/route'));
check("members receive participant totals", !budgetRoute.includes("participant_totals: _participantTotals"));
check("members receive full allocations", !budgetRoute.includes("allocation.userId === req.user!.sub"));
check("participant breakdown visible to all members", budgetView.includes('{participantTotals.length > 0 && ('));
check("participant rows reuse ledger design", budgetView.includes('className={styles.ledgerRow}'));
check("OpenRouter provider fallbacks enabled", aiProvider.includes("allow_fallbacks: true"));
check("chat parameter matching is not over-restricted", aiProvider.includes('require_parameters: task !== "chat"'));
check("WebSocket does not close CONNECTING socket", groupChat.includes("WebSocket.CONNECTING") && groupChat.includes("WebSocket.OPEN) return"));

console.log(`${passed}/${passed + failed} runtime fix checks passed`);
if (failed) process.exit(1);
