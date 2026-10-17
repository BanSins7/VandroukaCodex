// Static safety checks for the October trip-calendar and personal-budget update.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (path) => readFileSync(path, "utf8");
const cal = read("client/src/components/trip-workspace/TripCalendarView.tsx");
const calCss = read("client/src/components/trip-workspace/TripCalendarView.module.scss");
const group = read("client/src/components/trip-workspace/TripGroupView.tsx");
const panel = read("client/src/components/trip-workspace/TripChatParticipantsPanel.tsx");
const profile = read("client/src/components/trip-workspace/TripMemberProfileModal.tsx");
const settings = read("client/src/components/trip-workspace/TripSettingsView.tsx");
const settingsCss = read("client/src/components/trip-workspace/TripSettingsView.module.scss");
const budget = read("client/src/components/trip-workspace/TripBudgetView.tsx");
const hooks = read("client/src/hooks/useTripWorkspaceSections.ts");
const server = read("server/src/trips/routes/budget.ts");
const migration = read("server/migrations/096_trip_personal_budgets.sql");
const checks = [
  ["Phone calendar nav hidden", calCss.includes(".headerActions { display: none; }")],
  ["Week edge swipe navigation", cal.includes("onTouchStart={(event) => {") && cal.includes("start.atEnd")],
  ["Drag listeners only on handle", cal.includes("className={styles.eventDragHandle} {...attributes} {...listeners}") && !cal.includes("{...(!disabled ? listeners : {})}")],
  ["Card touch scroll restored", calCss.includes(".eventCardWrap { touch-action: pan-y;") && calCss.includes(".dayDropArea { touch-action: pan-y;")],
  ["Optional coordinates on every viewport", cal.includes("handleSaveNewEvent(true)") && cal.includes("!addEventCoordinates && !skipCoordinates")],
  ["Cornflower add button", calCss.includes(".addEventSaveButton { background: var(--c-brand)")],
  ["No readiness in group, chat or profile", [group, panel, profile].every(s => !s.includes("readinessScore") && !s.includes("avgReadiness"))],
  ["Member readiness/status badges removed", [group, panel, profile].every(s => !s.includes("statusTone(member.status)") && !s.includes("statusLabel(member.status)"))],
  ["No status editing in profile", !profile.includes("STATUS_OPTIONS.map")],
  ["Settings no longer shows participant status", !settings.includes("memberStatusLabel(member.status") && settingsCss.includes(".readOnlyHint { margin: 0 0 26px;")],
  ["No participant breakdown or empty-chart hint", !budget.includes("{participantTotals.length > 0 && (") && !budget.includes('t("tripWorkspace.budget.chartEmpty")')],
  ["No payer or split selector in expense form", !budget.includes('label={t("tripWorkspace.budget.splitPolicy")}') && !budget.includes('name="expense-participant"')],
  ["Personal spending caps are editable", budget.includes("saveTripPersonalBudget(") && hooks.includes("/budget/personal")],
  ["Only own ledgers returned", server.includes("expense.paid_by === req.user!.sub && expense.sourceKind")],
  ["Payer, split, update and delete protected", server.includes("BUDGET_OWN_EXPENSE_ONLY") && server.includes("BUDGET_PAYER_FORBIDDEN") && (server.match(/existing\.created_by !== req\.user!\.sub \|\| existing\.paid_by !== req\.user!\.sub/g) || []).length === 2],
  ["Personal mutation authenticated", server.includes('budgetRouter.patch("/personal"') && server.includes("access.role === \"curator\"")],
  ["Organizer shared PATCH never leaks the ledger", !server.includes("return res.json(await loadBudgetSection(tripId, req.user!.sub, trip))")],
  ["Additive migration", migration.includes("CREATE TABLE IF NOT EXISTS trip_personal_budgets") && !/\bDROP TABLE\b|\bDELETE FROM\b/i.test(migration)],
];
for (const [name, pass] of checks) { assert.ok(pass, name); console.log("PASS", name); }
console.log("Trip mobile/calendar/personal budget static QA: " + checks.length + " checks passed");
