import fs from "node:fs";

const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const checks = [];
const check = (name, ok) => checks.push({ name, ok: Boolean(ok) });

const friendsUi = read("client/src/screens/PersonalSessionPage.tsx");
const friendsCss = read("client/src/screens/PersonalSessionPage.module.scss");
const friendsRoutes = read("server/src/friends/routes.ts");
const friendsService = read("server/src/friends/service.ts");
const sharedCount = read("server/src/friends/sharedCount.ts");
const mapApi = read("client/src/lib/mapApi.ts");
const geocodeRoute = read("server/src/routes/geocode.ts");
const workspace = read("client/src/components/trip-workspace/TripWorkspaceLayoutClient.tsx");
const serverIndex = read("server/src/index.ts");
const wsHandlers = read("server/src/ws/handlers.ts");
const tripsIndex = read("server/src/trips/routes/index.ts");
const chatRoutes = read("server/src/trips/routes/chat.ts");
const groupChatAi = read("client/src/app/api/ai/group-chat/route.ts");
const aiProvider = read("client/src/lib/aiProvider.ts");
const internalRoutes = read("server/src/internal/routes.ts");
const serverLlm = read("server/src/llmProvider.ts");
const calendarBuild = read("server/src/trips/calendarFromRoute.ts");
const calendarRoute = read("server/src/trips/routes/calendar.ts");
const calendarUi = read("client/src/components/trip-workspace/TripCalendarView.tsx");
const serverDates = read("server/src/lib/tripTravelDates.ts");
const clientDates = read("client/src/lib/tripTravelDates.ts");

check("friend card no longer renders note/status text", !friendsUi.includes("<p>{friend.note}</p>"));
check("request buttons live below identity instead of a third overflow column", friendsCss.includes(".requestCard {\n  grid-template-columns: 50px minmax(0, 1fr);") && friendsCss.includes(".requestActions {\n  grid-column: 2;"));
check("friend request grid is single bounded column", friendsCss.includes(".requestGrid") && friendsCss.includes("minmax(0, 680px)"));
check("unknown email is rejected by server", friendsRoutes.includes('code: "FRIEND_USER_NOT_FOUND"') && friendsRoutes.includes("if (!invitee)"));
check("unknown email has a dedicated UI error", friendsUi.includes('personal.friends.userNotFound'));
check("mutual count uses friendship intersection", sharedCount.includes("INNER JOIN friendships theirs") && !sharedCount.includes("shared_trips"));
check("new friendship refreshes mutual counts for both users", friendsService.includes("recomputeSharedCountsForUser(userId)") && friendsService.includes("recomputeSharedCountsForUser(friendId)"));
check("world geocoding is explicitly allowed by backend", geocodeRoute.includes("allowOutsideBelarus") && geocodeRoute.includes("req.query.allowOutsideBelarus"));
check("departure geocoding prefers BELTRIP backend proxy", mapApi.includes("${getPublicApiBase()}/geocode?") && mapApi.includes('params.set("allowOutsideBelarus", "1")'));
check("trip workspace no longer redirects free members to billing", !workspace.includes("reason=group_access") && !workspace.includes("router.replace("));
check("free members are not rejected from trip subroutes by billing", !tripsIndex.includes("TRIP_PAYMENT_REQUIRED") && !tripsIndex.includes("isParticipantBillingProtectedPath"));
check("free members keep the workspace websocket", !serverIndex.includes("HTTP/1.1 402 Payment Required") && !wsHandlers.includes("Paid group access required"));
check("group chat itself remains paid-only", chatRoutes.includes("SUBSCRIPTION_REQUIRED") && chatRoutes.includes('billing.tier === "FREE"'));
check("Alesya itself remains paid-only", groupChatAi.includes("ALESYA_SUBSCRIPTION_REQUIRED") && groupChatAi.includes('payload.tier === "FREE"'));
check("Alesya non-stream completions prefer backend AI proxy", aiProvider.includes("/api/internal/ai/chat-completions") && aiProvider.includes("x-service-token"));
check("backend exposes protected AI completion proxy", internalRoutes.includes('internalRouter.post("/ai/chat-completions"') && internalRoutes.includes("createServerChatCompletion"));
check("OpenRouter allows provider fallback", serverLlm.includes("allow_fallbacks: true"));
check("chat requests do not require strict provider parameter matching", serverLlm.includes('require_parameters: (options.task ?? "chat") !== "chat"'));
check("completed onboarding dates win over stale server columns", serverDates.includes("cs.onboardingCompleted === true") && serverDates.includes("startDate = creationStart"));
check("completed onboarding dates win over stale client columns", clientDates.includes("creationState?.onboardingCompleted") && clientDates.includes("returnDate"));
check("calendar rebuild extends through the last visible route day", calendarBuild.includes("lastVisibleRouteDay") && calendarBuild.includes("routeEndDate"));
check("calendar has route/event parity repair", calendarBuild.includes("ensureCalendarMatchesRoute") && calendarRoute.includes("await ensureCalendarMatchesRoute(tripId)"));
check("startup repairs existing partial calendars", calendarBuild.includes("calendar repaired from route"));
check("calendar UI extends its visible end through route max day", calendarUi.includes("routeEndDate") && calendarUi.includes("configuredTripEndDate") && calendarUi.includes("maxDay"));

let passed = 0;
for (const item of checks) {
  console.log(`${item.ok ? "PASS" : "FAIL"} ${item.name}`);
  if (item.ok) passed += 1;
}
console.log(`\n${passed}/${checks.length} QA batch 2 checks passed`);
if (passed !== checks.length) process.exit(1);
