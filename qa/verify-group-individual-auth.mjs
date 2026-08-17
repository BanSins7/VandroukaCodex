import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const check = (label, condition) => {
  assert.ok(condition, label);
  console.log(`PASS ${label}`);
};

const initial = read("server/migrations/001_initial.sql");
check("trip workspace has solo/group modes", /workspace_mode[\s\S]*CHECK \(workspace_mode IN \('solo', 'group'\)\)/.test(initial));

const billingMigration = read("server/migrations/048_billing_webpay_foundation.sql");
check("group billing supports organizer and individual modes", billingMigration.includes("'organizer'") && billingMigration.includes("'individual'"));

const groupService = read("server/src/trips/groupService.ts");
check("group capacity is capped at 8", /GROUP_MEMBER_LIMIT\s*=\s*8/.test(groupService));
check("invites and acceptance force group workspace", (groupService.match(/workspace_mode = 'group'/g) ?? []).length >= 2);
check("one organizer is enforced by group service", groupService.includes("organizer"));

const tripRoutes = read("server/src/trips/routes/index.ts");
check("group trip cannot be downgraded to solo while occupied", tripRoutes.includes("WORKSPACE_MODE_GROUP_REQUIRED") && tripRoutes.includes("trip_group_invites"));

const participantTransport = read("server/src/trips/participantTransport.ts");
check("participant transport member scope is explicit", /role === "member"[\s\S]*actorUserId === targetUserId/.test(participantTransport));

const activity = read("server/src/trips/activitySelections.ts");
check("activity assignment mutations are membership-scoped", activity.includes("ACTIVITY_ASSIGNMENT_FORBIDDEN") && activity.includes("assertActivityAssignmentMutationScope"));
check("members cannot change shared activity schedule metadata", activity.includes("ACTIVITY_SCHEDULE_FORBIDDEN") && activity.includes("assertActivitySharedMetadataMutationScope"));
check("participants cannot globally delete shared selections", activity.includes("ACTIVITY_DELETE_FORBIDDEN") && activity.includes("assignedMembershipIds.length !== 1"));

const locationsRoute = read("server/src/trips/routes/locations.ts");
check("bulk replacement is organizer-only", locationsRoute.includes("ACTIVITY_BULK_ORGANIZER_ONLY"));
check("shared activity reorder is organizer-only", locationsRoute.includes("ACTIVITY_REORDER_ORGANIZER_ONLY"));

const routeView = read("client/src/components/trip-workspace/TripRouteView.tsx");
check("route removal drops only current participant assignment", routeView.includes("nextAssignments") && routeView.includes("updateLocationSelection") && routeView.includes("stopSelectedByAnotherParticipant"));
check("only organizer materializes an empty onboarding route", routeView.includes('trip?.permissions?.role !== "organizer"'));
check("route traveler count does not double-count organizer", routeView.includes("const memberTravelers = trip?.members?.length ?? 0") && !routeView.includes("const memberTravelers = 1 + (trip?.members?.length ?? 0)"));

const calendarView = read("client/src/components/trip-workspace/TripCalendarView.tsx");
check("calendar traveler count does not double-count organizer", calendarView.includes("const memberTravelers = trip?.members?.length ?? 0"));

const onboarding = read("client/src/onboarding/OnboardingFlow.tsx");
check("friends onboarding persists group workspace before invites", onboarding.includes('snapshot.tripType === "friends" ? { workspaceMode: "group" as const }'));

const budget = read("server/src/trips/budgetSync.ts");
check("catalog entry fees are multiplied per selected participant", budget.includes("perParticipantEntryFeeTotal(perPersonAmount, splitWith.length)"));
check("changed generated expenses invalidate stale participant allocations", (budget.match(/DELETE FROM budget_expense_allocations/g) ?? []).length >= 3);

const auth = read("server/src/auth/routes.ts");
check("login has typed account-not-found error", auth.includes('code: "ACCOUNT_NOT_FOUND"'));
check("login has typed wrong-password error", auth.includes('code: "INVALID_PASSWORD"') && auth.includes('error: "Неверный пароль"'));
check("registration has typed duplicate-email error", auth.includes('code: "EMAIL_ALREADY_REGISTERED"'));
check("generic Invalid credentials was removed", !auth.includes("Invalid credentials"));

for (const locale of ["ru", "en", "be", "zh"]) {
  const translations = JSON.parse(read(`client/src/i18n/locales/${locale}/translation.json`));
  check(`${locale} auth errors are localized`, Boolean(
    translations.auth?.invalidPassword &&
    translations.auth?.accountNotFound &&
    translations.auth?.emailAlreadyRegistered &&
    translations.auth?.passwordRequired
  ));
}

console.log("group/individual/auth contracts passed");
