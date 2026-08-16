import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const failures = [];
const checks = [];

function read(rel) {
  const full = path.join(root, rel);
  if (!fs.existsSync(full)) {
    failures.push(`missing: ${rel}`);
    return "";
  }
  return fs.readFileSync(full, "utf8");
}

function expectText(rel, pattern, label) {
  const text = read(rel);
  const ok = typeof pattern === "string" ? text.includes(pattern) : pattern.test(text);
  checks.push({ label, ok });
  if (!ok) failures.push(`${label} (${rel})`);
}

expectText("client/src/styles/globals.scss", "min-width: 320px", "global 320px floor");
expectText("client/src/styles/globals.scss", /font-size:\s*16px/, "mobile form controls prevent iOS zoom");
expectText("client/src/styles/_mixins.scss", /max-width:\s*360px/, "page container has ultra-narrow spacing");
expectText("client/src/components/PublicLayout.module.scss", "TZ RESPONSIVE HARDENING", "public shell narrow layout");
expectText("client/src/app/(app)/AppShell.module.scss", "TZ RESPONSIVE HARDENING", "account shell narrow layout");
expectText("client/src/components/ui/Modal.module.scss", "TZ RESPONSIVE HARDENING", "modal narrow layout");
expectText("client/src/components/ui/Drawer.module.scss", "TZ RESPONSIVE HARDENING", "drawer narrow layout");
expectText("client/src/screens/PersonalSessionPage.module.scss", "TZ RESPONSIVE HARDENING", "dashboard narrow layout");
expectText("client/src/screens/ProfileScreen.module.scss", "TZ RESPONSIVE HARDENING", "profile narrow layout");
expectText("client/src/screens/PlannerScreen.module.scss", "TZ RESPONSIVE HARDENING", "planner narrow layout");
expectText("client/src/screens/EstimatesScreen.module.scss", "TZ RESPONSIVE HARDENING", "estimate narrow layout");
expectText("client/src/screens/SettingsScreen.module.scss", "TZ RESPONSIVE HARDENING", "settings narrow layout");
expectText("client/src/screens/ChatScreen.module.scss", "ultra-narrow chat", "chat narrow layout");
expectText("client/src/components/GroupManagement.module.scss", "TZ RESPONSIVE HARDENING", "group management narrow layout");
expectText("client/src/components/BillingDashboard.module.scss", "TZ RESPONSIVE HARDENING", "billing narrow layout");
expectText("client/src/components/screens/CatalogScreenClient.module.scss", "TZ RESPONSIVE HARDENING", "catalog narrow layout");
expectText("client/src/components/Blog.module.scss", "TZ RESPONSIVE HARDENING", "blog narrow layout");
expectText("client/src/registration/ProfileRegistrationFlow.module.scss", "TZ RESPONSIVE HARDENING", "registration narrow layout");
expectText("client/src/components/NotificationCenter.module.scss", "100dvw", "notifications fit narrow viewport");
expectText("client/src/components/QRModal.module.scss", "calc(100dvw - 72px)", "QR modal fits narrow viewport");
expectText("client/src/components/trip-workspace/TripWorkspaceShell.module.scss", "TZ RESPONSIVE HARDENING", "trip workspace shell narrow layout");
for (const name of ["TripRouteView", "TripCalendarView", "TripLocationsView", "TripBudgetView", "TripChatView", "TripSettingsView", "TripGroupView", "TripAssistantView"]) {
  expectText(`client/src/components/trip-workspace/${name}.module.scss`, "TZ RESPONSIVE HARDENING", `${name} narrow layout`);
}
for (const name of ["TripGoalStep", "TransportStep", "TripSummaryStep", "RoutePlanningStep", "InviteFriendsStep", "RoutePlaceModal"]) {
  expectText(`client/src/onboarding/${name}.module.scss`, "TZ RESPONSIVE HARDENING", `${name} narrow onboarding`);
}
expectText("client/src/payload/styles/admin.css", "TZ RESPONSIVE HARDENING", "admin/CMS narrow layout");
expectText("server/landing/src/index.css", "TZ RESPONSIVE HARDENING", "separate landing narrow layout");
expectText("server/landing/src/components/Header.tsx", "max-w-[112px]", "landing header prevents 320px collisions");
expectText("server/landing/src/components/FlowSection.tsx", "w-full sm:w-auto", "landing CTA stacks on mobile");
expectText("client/src/components/pages/TariffsContent.module.scss", /overflow-x:\s*auto/, "tariff comparison table scrolls internally");
expectText("client/src/payload/styles/admin.css", /overflow-x:\s*auto/, "admin tables scroll internally");
expectText("qa/e2e/responsive-tz.spec.mjs", "320", "responsive E2E includes 320px");

for (const item of checks) {
  console.log(`${item.ok ? "PASS" : "FAIL"} ${item.label}`);
}
console.log(`\n${checks.filter((x) => x.ok).length}/${checks.length} responsive-TZ static checks passed`);
if (failures.length) {
  console.error("\nResponsive-TZ verification failed:");
  failures.forEach((failure) => console.error(`- ${failure}`));
  process.exit(1);
}
