import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const exists = (rel) => fs.existsSync(path.join(root, rel));
const checks = [];

function check(name, condition, details = "") {
  const ok = Boolean(condition);
  checks.push({ name, ok, details });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${!ok && details ? ` — ${details}` : ""}`);
}

const migration = read("server/migrations/048_billing_webpay_foundation.sql");
check("migration 048 adds trip billing mode", migration.includes("billing_mode") && migration.includes("organizer") && migration.includes("individual"));
for (const table of ["billing_payments", "billing_subscriptions", "billing_payment_events", "billing_tester_privileges", "billing_audit_log"]) {
  check(`migration creates ${table}`, migration.includes(`CREATE TABLE IF NOT EXISTS ${table}`));
}
check("payment amount stored in minor units/BYN", migration.includes("amount_minor BIGINT") && migration.includes("currency = ''BYN''"));
check("payment status lifecycle exists", ["pending", "processing", "paid", "failed", "cancelled", "refunded"].every((status) => migration.includes(`''${status}''`)));
check("payment ledger survives user/trip deletion", migration.includes("user_id %s REFERENCES users(id) ON DELETE SET NULL") && migration.includes("payer_user_ref TEXT NOT NULL") && migration.includes("trip_id %s REFERENCES trips(id) ON DELETE SET NULL"));

const plans = read("server/src/billing/plans.ts");
check("server owns BYN price env", ["BILLING_PAID_MONTHLY_BYN", "BILLING_PAID_ANNUAL_BYN", "BILLING_ESCORT_MONTHLY_BYN", "BILLING_ESCORT_ANNUAL_BYN"].every((key) => plans.includes(key)));
check("mock is impossible in production", plans.includes("if (billingProviderMode() !== \"mock\") return false") && plans.includes("return !production"));
check("real WebPay readiness requires credentials", ["WEBPAY_SHOP_ID", "WEBPAY_SECRET", "WEBPAY_CHECKOUT_URL"].every((key) => plans.includes(key)));

const service = read("server/src/billing/service.ts");
check("checkout amount comes from server plan", service.includes("const plan = getBillingPlan(input.tier, input.period)") && service.includes("plan.amountMinor"));
check("checkout service accepts no client amount", !/createCheckout\(input:[\s\S]{0,500}\bamount\s*:/m.test(service) && !service.includes("input.amount"));
check("only organizer can buy whole-group entitlement", service.includes("Only the organizer can pay for the whole group") && service.includes("GROUP_PAYMENT_FORBIDDEN"));
check("whole-group checkout requires organizer mode", service.includes("GROUP_BILLING_MODE_REQUIRED"));
check("individual checkout blocked in organizer-paid group", service.includes("GROUP_ORGANIZER_PAYMENT_REQUIRED"));
check("paid organizer mode cannot be silently switched away", service.includes("GROUP_SUBSCRIPTION_ACTIVE") && service.includes("GROUP_PAYMENT_PENDING"));
check("subscription activation is serialized", service.includes("SELECT id FROM users WHERE id = $1 FOR UPDATE") && service.includes("SELECT id FROM trips WHERE id = $1 FOR UPDATE"));
check("repeat paid mock result is idempotent", service.includes('if (payment.status === "paid") return mapPayment(payment)'));
check("mock payment resolution is owner-only", service.includes("if (payment.user_id !== userId)") && !service.includes("payment.user_id !== userId && !tester"));
check("tester group override limited to owned groups", service.includes("Tester group overrides are limited to your own groups"));
check("tester actions are audited", service.includes("tester.subscription.granted") && service.includes("tester.subscription.revoked"));
check("organizer mode never falls back to personal subscription", service.includes("Organizer-paid and individual-paid are mutually exclusive group modes") && /if \(billingMode === "organizer"\)[\s\S]*?tier: "FREE"[\s\S]*?paymentRequired: true/.test(service));
check("subscription period uses clamped calendar arithmetic", service.includes("originalDay") && service.includes("lastDay") && service.includes("Math.min(originalDay, lastDay)"));
check("tester secret claim is impossible in production", service.includes("if (production) return false") && !service.includes("BILLING_TESTER_CLAIM_IN_PRODUCTION"));
check("tester allowlist does not auto-grant premium", !service.includes("BILLING_TESTER_ALWAYS_PREMIUM"));

const routes = read("server/src/billing/routes.ts");
check("billing exposes plans/me/access/checkout", ["/plans", "/me", "/access/:tripId", "/checkout"].every((route) => routes.includes(`\"${route}\"`)));
check("checkout schema has no amount/currency", !/const checkoutSchema[\s\S]{0,700}\bamount\s*:/m.test(routes) && !/const checkoutSchema[\s\S]{0,700}\bcurrency\s*:/m.test(routes));
check("checkout and tester claim are rate limited", routes.includes("checkoutRateLimit") && routes.includes("testerClaimRateLimit"));
check("WebPay callback remains safely blocked pending official contract", routes.includes("/webpay/callback") && routes.includes("WEBPAY_ADAPTER_PENDING"));

const index = read("server/src/index.ts");
check("billing router mounted", index.includes('app.use("/api/billing", billingRouter)'));
check("WebSocket upgrade checks paid entitlement", index.includes("getEffectiveBillingAccess") && index.includes("402 Payment Required"));

const profile = read("server/src/profile/routes.ts");
check("profile cannot self-grant billing", profile.includes("BILLING_READ_ONLY"));

const subscription = read("client/src/types/subscription.ts");
check("FREE has no Alesya/group chat", /case SubscriptionTier\.FREE:[\s\S]*?canAccessGroupChat:\s*false[\s\S]*?canAccessAlesya:\s*false/.test(subscription));
check("FREE route cap is 5", /case SubscriptionTier\.FREE:[\s\S]*?maxRoutePoints:\s*5/.test(subscription));
check("tier metadata contains no static paid prices", !subscription.includes("price:") && !subscription.includes("currency:"));

const store = read("client/src/store/subscriptionStore.ts");
check("subscription store loads backend authority", store.includes('api.get<BillingMe>("/billing/me")') && store.includes("/billing/access/"));
check("subscription store has no local persistence", !store.includes("persist(") && !store.includes("localStorage"));

const aiRoute = read("client/src/app/api/ai/group-chat/route.ts");
check("direct Alesya API is billing-gated", aiRoute.includes("/billing/access/") && aiRoute.includes("SUBSCRIPTION_REQUIRED"));

const chatRoute = read("server/src/trips/routes/chat.ts");
check("server group chat is billing-gated", chatRoute.includes("getEffectiveBillingAccess") && chatRoute.includes("SUBSCRIPTION_REQUIRED"));

const locations = read("server/src/trips/routes/locations.ts");
const activitySelections = read("server/src/trips/activitySelections.ts");
const route = read("server/src/trips/routes/route.ts");
check("server enforces FREE selection cap", locations.includes('billing.tier === "FREE" ? 5 : null') && activitySelections.includes("ROUTE_POINT_LIMIT") && locations.includes("maxSelections"));
check("server enforces FREE route cap", route.includes("ROUTE_POINT_LIMIT") && route.includes("maxRoutePoints: 5"));

const join = read("client/src/components/JoinTripClient.tsx");
check("accepted unpaid invite goes to billing", join.includes("access.paymentRequired") && join.includes("reason=group_invite"));
const workspace = read("client/src/components/trip-workspace/TripWorkspaceLayoutClient.tsx");
check("direct unpaid member workspace access redirects to billing", workspace.includes("access.isOrganizer || !access.paymentRequired") && workspace.includes("reason=group_access"));

check("billing dashboard exists", exists("client/src/components/BillingDashboard.tsx"));
check("local mock payment simulator exists", exists("client/src/components/MockPaymentPage.tsx"));
check("public payment information exists", exists("client/src/components/pages/PaymentInfoContent.tsx") && exists("client/src/app/(app)/payment-info/page.tsx"));
check("billing architecture documentation exists", exists("docs/billing-webpay.md"));

const onboardingLayout = read("client/src/onboarding/OnboardingLayout.tsx");
const onboardingRouteStep = read("client/src/onboarding/RoutePlanningStep.tsx");
const onboardingAiRoute = read("client/src/app/api/ai/onboarding/route.ts");
const onboardingRouteAi = read("client/src/app/api/ai/onboarding-route/route.ts");
check("FREE onboarding does not render Alesya", !onboardingLayout.includes("OnboardingAlesyaWidget"));
check("FREE onboarding route suggestions are catalog-only", !onboardingRouteStep.includes("/api/ai/onboarding-route") && onboardingRouteStep.includes("fetchCatalogSuggestionsForGoal"));
check("legacy free onboarding AI endpoints are blocked", onboardingAiRoute.includes("FREE_ONBOARDING_AI_DISABLED") && onboardingRouteAi.includes("FREE_ONBOARDING_AI_DISABLED"));

const clientTreeFiles = [
  "client/src/screens/SettingsScreen.tsx",
  "client/src/screens/ProfileScreen.tsx",
  "client/src/store/profileStore.ts",
  "client/src/components/BillingDashboard.tsx",
].map(read).join("\n");
check("legacy fake checkout/profile billing mutation removed", !clientTreeFiles.includes("/payments/checkout") && !clientTreeFiles.includes("updateBilling"));
check("settings embeds server-authoritative billing dashboard", read("client/src/screens/SettingsScreen.tsx").includes("<BillingDashboard />"));
const currentPlanSurfaces = [
  "client/src/components/AppShellNext.tsx",
  "client/src/screens/PersonalSessionPage.tsx",
  "client/src/components/UpgradeModal.tsx",
  "client/src/components/pages/TariffsContent.tsx",
].map(read).join("\n");
check("paid price surfaces no longer read static tier prices", !currentPlanSurfaces.includes("tierInfo.price") && !currentPlanSurfaces.includes("info.price") && !currentPlanSurfaces.includes("plan.price"));

for (const locale of ["ru", "en", "be", "zh"]) {
  const rel = `client/src/i18n/locales/${locale}/translation.json`;
  let data;
  try { data = JSON.parse(read(rel)); } catch { data = null; }
  check(`${locale} billing translations parse`, Boolean(data?.billing?.title && data?.billing?.mockTitle && data?.paymentInfo?.methodsTitle));
}


const migration49 = read("server/migrations/049_billing_escort_request_owner.sql");
check("escort requests are tied to authenticated requester", migration49.includes("requester_user_id") && migration49.includes("REFERENCES users(id)"));

const tripRoutesIndex = read("server/src/trips/routes/index.ts");
check("unpaid invited members are server-gated from private workspace", tripRoutesIndex.includes("TRIP_PAYMENT_REQUIRED") && tripRoutesIndex.includes("isParticipantBillingProtectedPath") && tripRoutesIndex.includes('result.access.role === "member"'));

const escortRoute = read("server/src/routes/escort.ts");
check("escort request API requires authentication", escortRoute.includes("requireAuth") && escortRoute.includes('escortRouter.post("/", requireAuth'));
check("escort request API requires ESCORT entitlement", escortRoute.includes('access.tier !== "ESCORT"') && escortRoute.includes("ESCORT_SUBSCRIPTION_REQUIRED"));
check("escort request stores requester identity", escortRoute.includes("requester_user_id") && escortRoute.includes("req.user!.sub"));

const invitePicker = read("client/src/components/trip-workspace/GroupBillingModePicker.tsx");
check("invite flow exposes organizer-vs-individual billing choice", invitePicker.includes('/billing/trips/${encodeURIComponent(tripId)}/mode') && invitePicker.includes("invitePaymentOrganizer") && invitePicker.includes("invitePaymentIndividual"));
check("both invite surfaces embed billing choice", read("client/src/components/trip-workspace/TripInviteControls.tsx").includes("<GroupBillingModePicker") && read("client/src/components/trip-workspace/TripGroupView.tsx").includes("<GroupBillingModePicker"));

const tariffPage = read("client/src/components/pages/TariffsContent.tsx");
check("annual discount is computed from server prices", tariffPage.includes("annualDiscountPercent") && !tariffPage.includes("−17%"));

const billingDashboard = read("client/src/components/BillingDashboard.tsx");
check("ESCORT subscription links to real support request flow", billingDashboard.includes("<EscortRequestForm") && billingDashboard.includes("escortAccessTitle"));

const failed = checks.filter((item) => !item.ok);
console.log(`\n${checks.length - failed.length}/${checks.length} billing foundation checks passed`);
if (failed.length) process.exit(1);
