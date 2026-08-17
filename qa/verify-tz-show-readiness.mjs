import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const root = process.cwd();
let passed = 0;
let failed = 0;

function read(rel) {
  return fs.readFileSync(path.join(root, rel), 'utf8');
}
function check(label, condition) {
  if (condition) {
    passed += 1;
    console.log(`PASS ${label}`);
  } else {
    failed += 1;
    console.error(`FAIL ${label}`);
  }
}
function includes(rel, needle) {
  return read(rel).includes(needle);
}
function matches(rel, re) {
  return re.test(read(rel));
}

const locationsView = 'client/src/components/trip-workspace/TripLocationsView.tsx';
const locationHook = 'client/src/hooks/useTripWorkspaceSections.ts';
const selections = 'server/src/trips/activitySelections.ts';
const budget = 'server/src/trips/budgetSync.ts';
const guest = 'server/src/guestPlanner/service.ts';
const footer = 'client/src/components/PublicLayout.tsx';
const resources = 'client/src/admin/resources.ts';
const nav = 'client/src/payload/components/AdminNavLinks.tsx';
const browser = 'client/src/payload/components/ResourceBrowser.tsx';
const catalogPost = 'client/src/app/api/admin/content/catalog/route.ts';
const profile = 'client/src/screens/ProfileScreen.tsx';

// Activity catalog / independent participant selections.
check('trip catalog sends minPrice', includes(locationHook, 'params.set("minPrice"'));
check('trip catalog sends maxPrice', includes(locationHook, 'params.set("maxPrice"'));
check('trip locations renders min price control', includes(locationsView, 'tripWorkspace.locations.minPrice'));
check('trip locations renders max price control', includes(locationsView, 'tripWorkspace.locations.maxPrice'));
check('trip locations validates inverted price range', includes(locationsView, 'invalidPriceRange'));
check('selection update API helper exists', includes(locationHook, 'export async function updateLocationSelection'));
check('selection update sends assigned membership ids', includes(locationHook, 'assigned_membership_ids: payload.assignedMembershipIds'));
check('UI derives current trip membership', includes(locationsView, 'currentMembershipId'));
check('UI displays participants who selected activity', includes(locationsView, 'tripWorkspace.locations.selectedBy'));
check('UI supports select-for-self semantics', includes(locationsView, 'tripWorkspace.locations.selectForMe'));
check('UI supports remove-my-choice semantics', includes(locationsView, 'tripWorkspace.locations.removeMyChoice'));
check('server defaults new choice to actor membership', includes(selections, 'defaultMembershipForActor'));
check('server validates assigned memberships', includes(selections, 'validateAssignedMemberships'));
check('bulk selection insertion persists actor membership', matches(selections, /assigned_membership_ids[\s\S]{0,900}defaultMembershipForActor/));
check('direct selection defaults to actor membership', matches(selections, /input\.assignedMembershipIds === undefined[\s\S]{0,220}defaultMembershipForActor/));
check('guest import obtains organizer membership id', includes(guest, 'organizerMembershipId'));
check('guest import persists organizer assignment', matches(guest, /assigned_membership_ids[\s\S]{0,500}organizerMembershipId/));

// Budget must follow participant choice rather than charge everyone blindly.
check('budget loads membership-to-user mapping', includes(budget, 'userIdByMembershipId'));
check('route fee rows include assigned memberships', includes(budget, 'assigned_membership_ids'));
check('budget resolves selected membership users', includes(budget, 'assignedUserIds'));
check('budget splits selected activity among selectors', includes(budget, 'const splitWith = assignedUserIds.length > 0 ? assignedUserIds : participants.splitWith'));
check('budget refreshes allocation rows when split changes', includes(budget, 'DELETE FROM budget_expense_allocations'));

// Public/footer acceptance polish.
check('public footer contains Blog link', includes(footer, 'href("/blog")'));
check('public footer contains developer link', includes(footer, 'https://dioxoid.com'));

// Admin/CMS acceptance surface.
check('admin exposes billing payments', includes(resources, '"billing-payments"'));
check('admin exposes billing subscriptions', includes(resources, '"billing-subscriptions"'));
check('admin billing payments restricted to operations roles', matches(resources, /"billing-payments"\s*:\s*\{[\s\S]{0,120}roles:\s*operations/));
check('admin technical RAG restricted to operations roles', matches(resources, /"rag-health"\s*:\s*\{[\s\S]{0,120}roles:\s*operations/));
check('admin navigation has billing section', includes(nav, 'title: "Биллинг"'));
check('admin navigation links static pages CMS', includes(nav, '["Статические страницы", "/admin/collections/pages"]'));
check('technical monitoring hidden from content-manager', matches(nav, /title: "Система", roles: \["superadmin", "admin"\]/));
check('admin catalog supports add action', includes(browser, 'Добавить место'));
check('admin catalog supports archive action', includes(browser, 'Архивировать'));
check('admin catalog supports restore action', includes(browser, 'Восстановить'));
check('admin catalog create API exists', fs.existsSync(path.join(root, catalogPost)));
check('catalog create API uses draft/inactive state', matches(catalogPost, /false,[\s\S]{0,80}'draft'/));
check('catalog create API allows content manager', includes(catalogPost, '["superadmin", "admin", "content-manager"]'));
check('catalog create API writes admin audit', includes(catalogPost, 'writeAdminAudit'));

// Profile save must reflect server result, not fake success.
check('profile edit waits for backend PATCH', includes(profile, 'await api.patch<{ profile?: ProfileData }>("/profile"'));
check('profile edit handles duplicate email', includes(profile, 'error.status === 409'));
check('profile save disables while request is pending', includes(profile, 'disabled={saving}'));
check('profile success is shown after server response', matches(profile, /await api\.patch[\s\S]{0,900}setStatus\(t\("profileScreen\.status\.profileSaved"\)\)/));

// Locales for newly visible acceptance UI.
for (const locale of ['ru', 'en', 'be', 'zh']) {
  const rel = `client/src/i18n/locales/${locale}/translation.json`;
  const json = JSON.parse(read(rel));
  const loc = json?.tripWorkspace?.locations;
  check(`${locale}: price filter translations`, Boolean(loc?.minPrice && loc?.maxPrice && loc?.priceRangeError));
  check(`${locale}: participant selection translations`, Boolean(loc?.selectedBy && loc?.selectForMe && loc?.removeMyChoice));
  check(`${locale}: profile email conflict translation`, Boolean(json?.profileScreen?.status?.emailInUse));
  check(`${locale}: public footer blog translation`, Boolean(json?.publicLayout?.blog));
}

console.log(`\n${passed}/${passed + failed} TZ show-readiness checks passed`);
if (failed) process.exit(1);
