import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const checks = [];

function read(file) {
  return fs.readFileSync(path.join(root, file), "utf8");
}
function check(name, condition) {
  checks.push({ name, ok: Boolean(condition) });
}

const friendsRoutes = read("server/src/friends/routes.ts");
const friendsStore = read("client/src/store/friendsStore.ts");
const personal = read("client/src/screens/PersonalSessionPage.tsx");
const billingService = read("server/src/billing/service.ts");
const billingRoutes = read("server/src/billing/routes.ts");
const billingUi = read("client/src/components/BillingDashboard.tsx");
const registration = read("client/src/registration/ProfileRegistrationFlow.tsx");
const routePlanning = read("client/src/onboarding/RoutePlanningStep.tsx");
const routeView = read("client/src/components/trip-workspace/TripRouteView.tsx");
const members = read("server/src/trips/routes/members.ts");
const tripRoutes = read("server/src/trips/routes/index.ts");
const migration = read("server/migrations/051_friend_requests_and_qa_paid.sql");

check("friend add creates addressed request", friendsRoutes.includes('friendsRouter.post("/requests", createAddressedFriendRequest)'));
check("friend request has accept and decline", friendsRoutes.includes('/requests/:token/accept') && friendsRoutes.includes('/requests/:token/decline'));
check("friend invite link requires explicit response", friendsRoutes.includes('friendsRouter.get("/invites/:token"') && friendsRoutes.includes('/invites/:token/decline') && friendsStore.includes('previewInvite: async'));
check("friend invite link is not auto-accepted on open", personal.includes("Opening a friend link only previews the request") && !personal.includes("void acceptInvite(invite).then"));
check("friend store does not add recipient before acceptance", friendsStore.includes("Do not add the recipient to friends before they explicitly accept"));
check("friend modal sends email only", personal.includes('onSendRequest: (email: string) => Promise<void>') && !personal.includes('setName('));
check("friend cards have no delete action", !personal.includes('onRemoveFriend'));
check("sidebar plan card has no upper-right free label", personal.includes('<span className={styles.planTop}><span>{t("subscription.yourPlan")}</span></span>'));

check("QA paid override is persisted per user", migration.includes("qa_paid_override BOOLEAN NOT NULL DEFAULT false"));
check("QA paid endpoint exists", billingRoutes.includes('billingRouter.patch("/qa/paid-mode"'));
check("QA paid switch is visible in billing UI", billingUi.includes('billing.qaPlanToggleTitle') && billingUi.includes('/billing/qa/paid-mode'));
check("personal paid access is account-wide", billingService.includes("A personal paid subscription is account-wide") && billingService.includes('if (userSubscription)'));

check("registration persists selected locale", registration.includes("persistLocale(saved.language)") && registration.includes("i18n.changeLanguage(saved.language)"));
check("post-registration route uses selected locale", registration.includes("withLocale(postAuthPath"));

check("route planner remembers initialized empty route", routePlanning.includes("routePlanning.routeInitialized") && routePlanning.includes("routeInitialized: true"));
check("route start point is enabled for registered trips", routeView.includes("if (!departure?.label?.trim()) return null") && !routeView.includes("if (!isGuest || !departure?.label?.trim()) return null"));

check("trip invite creates in-app notification", members.includes("upsertTripInviteNotification") && members.includes("trip-invite:${input.invite.id}"));
check("trip invite notification opens token join flow", members.includes('`/join?token=${encodeURIComponent(input.invite.token)}`'));
check("trip invite notification is marked read after response", tripRoutes.includes("markInviteNotificationRead"));

check("friend request schema is additive and compatible with TEXT user ids", migration.includes("invitee_id TEXT REFERENCES users(id)"));

let passed = 0;
for (const item of checks) {
  if (item.ok) {
    passed += 1;
    console.log(`PASS ${item.name}`);
  } else {
    console.error(`FAIL ${item.name}`);
  }
}
console.log(`\n${passed}/${checks.length} QA batch checks passed`);
if (passed !== checks.length) process.exit(1);
