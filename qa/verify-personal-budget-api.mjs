/**
 * QA-only HTTP integration check for per-person budget permissions.
 * Run from C:\vandrouka with `node qa/verify-personal-budget-api.mjs`.
 * Requires the official QA stack, fixture users, and migration 096.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import { loadRuntimeEnv, repoRoot } from './env/runtime.mjs';
import { assertQaDatabaseUrl, assertQaServiceUrl } from './env/safety.mjs';

const runtime = loadRuntimeEnv(true);
const databaseUrl = runtime.QA_DATABASE_URL;
const { database, user } = assertQaDatabaseUrl(databaseUrl);
const url = assertQaServiceUrl(runtime.QA_API_URL, 'QA_API_URL', ['http:']);
if (database !== 'vandrouka_qa' || user !== 'vandrouka_qa' || new URL(url).hostname !== '127.0.0.1') {
  throw new Error('Refusing test outside the known isolated Vandrouka QA database/API');
}
const requireFromServer = createRequire(path.join(repoRoot, 'server', 'package.json'));
const { Pool } = requireFromServer('pg');
const pool = new Pool({ connectionString: databaseUrl, max: 2 });
const tripId = '20000000-0000-4000-8000-000000000002';
const ownerId = '10000000-0000-4000-8000-000000000001';
const memberId = '10000000-0000-4000-8000-000000000003';
const tripEndpoint = `/api/trips/${tripId}/budget`;
const saves = new Map();
const created = [];
let ownerToken = '';
let memberToken = '';
let completed = 0;

function pass(name) { completed++; console.log(`PASS ${name}`); }
async function api(route, { method = 'GET', body, token } = {}) {
  const response = await fetch(`${url}${route}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    redirect: 'manual',
    signal: AbortSignal.timeout(20_000),
  });
  const text = await response.text();
  let json;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { status: response.status, body: json };
}
function expectStatus(result, status, label) {
  assert.equal(result.status, status, `${label}: HTTP ${result.status}, expected ${status}; response ${JSON.stringify(result.body)?.slice(0, 450)}`);
}
async function login(role) {
  const email = runtime[`QA_${role}_EMAIL`];
  const password = runtime[`QA_${role}_PASSWORD`];
  assert.ok(email?.endsWith('@example.test') && password, `${role} QA credentials missing`);
  const reply = await api('/api/auth/login', { method: 'POST', body: { email, password } });
  expectStatus(reply, 200, `${role} login`);
  assert.ok(reply.body?.accessToken, `${role} token missing`);
  return reply.body.accessToken;
}
async function checkFixture() {
  const db = await pool.query(
    `SELECT (SELECT count(*)::int FROM users WHERE id::text = ANY($1::text[])) AS users,
            (SELECT count(*)::int FROM trip_members WHERE trip_id::text = $2 AND user_id::text = ANY($1::text[])) AS memberships,
            (SELECT count(*)::int FROM trips WHERE id::text = $2 AND owner_id::text = $3) AS trips,
            to_regclass('public.trip_personal_budgets') IS NOT NULL AS migration_applied,
            to_regclass('public.qa_fixture_aliases') IS NOT NULL AS fixtures_available`,
    [[ownerId, memberId], tripId, ownerId],
  );
  const result = db.rows[0];
  assert.equal(result?.users, 2, 'Fixture users missing. Run npm run qa:env:up.');
  assert.equal(result?.memberships, 2, 'Fixture membership missing. Run npm run qa:env:up.');
  assert.equal(result?.trips, 1, 'Fixture group trip missing. Run npm run qa:env:up.');
  assert.equal(result?.migration_applied, true, 'Migration 096 not applied. Run npm run qa:env:up.');
  assert.equal(result?.fixtures_available, true, 'Missing QA fixture aliases.');
  pass('Isolated QA schema, migration 096 and two fixture members');
}
async function snapshotLimits() {
  const records = await pool.query(
    'SELECT user_id, total_limit, category_limits_json FROM trip_personal_budgets WHERE trip_id = $1 AND user_id = ANY($2::text[])',
    [tripId, [ownerId, memberId]],
  );
  for (const id of [ownerId, memberId]) saves.set(id, records.rows.find((r) => r.user_id === id) ?? null);
}
async function cleanup() {
  // This script can write only to the exact local QA database above.
  for (const { id, token } of created) {
    try {
      const response = await api(`${tripEndpoint}/expenses/${encodeURIComponent(id)}`, { method: 'DELETE', token });
      if (![204, 404].includes(response.status)) console.error(`WARN cleanup expense ${id}: HTTP ${response.status}`);
    } catch (err) { console.error(`WARN API cleanup error for ${id}: ${err.message}`); }
  }
  for (const item of created) {
    // If an assertion failed before API cleanup, direct QA cleanup is a fallback.
    await pool.query('DELETE FROM budget_expenses WHERE id::text = $1 AND trip_id::text = $2', [item.id, tripId]).catch((e) => {
      console.error(`WARN QA expense cleanup: ${e.message}`);
    });
  }
  for (const id of [ownerId, memberId]) {
    if (!saves.has(id)) continue;
    const original = saves.get(id);
    if (!original) {
      await pool.query('DELETE FROM trip_personal_budgets WHERE trip_id = $1 AND user_id = $2', [tripId, id]);
    } else {
      await pool.query(
        `INSERT INTO trip_personal_budgets (trip_id, user_id, total_limit, category_limits_json)
         VALUES ($1, $2, $3, $4::jsonb)
         ON CONFLICT (trip_id, user_id) DO UPDATE SET
         total_limit = EXCLUDED.total_limit, category_limits_json = EXCLUDED.category_limits_json, updated_at = NOW()`,
        [tripId, id, original.total_limit, JSON.stringify(original.category_limits_json)],
      );
    }
  }
}

try {
  await checkFixture();
  ownerToken = await login('ORGANIZER');
  memberToken = await login('MEMBER');
  pass('Two independent authenticated QA sessions');
  await snapshotLimits();

  const saveA = await api(`${tripEndpoint}/personal`, {
    token: ownerToken, method: 'PATCH',
    body: { total_budget: 650, categories: [{ id: 'activities', limit: 120 }] },
  });
  expectStatus(saveA, 200, 'Organizer personal limit');
  const saveB = await api(`${tripEndpoint}/personal`, {
    token: memberToken, method: 'PATCH',
    body: { total_budget: 1200, categories: [{ id: 'activities', limit: 390 }] },
  });
  expectStatus(saveB, 200, 'Member personal limit');

  const [budgetA, budgetB] = await Promise.all([
    api(tripEndpoint, { token: ownerToken }), api(tripEndpoint, { token: memberToken }),
  ]);
  expectStatus(budgetA, 200, 'Organizer budget GET');
  expectStatus(budgetB, 200, 'Member budget GET');
  assert.equal(budgetA.body?.total_budget, 650);
  assert.equal(budgetB.body?.total_budget, 1200);
  const categoryA = budgetA.body.categories.find((x) => x.id === 'activities');
  const categoryB = budgetB.body.categories.find((x) => x.id === 'activities');
  assert.equal(categoryA?.limit, 120, 'Organizer activity cap wrong');
  assert.equal(categoryB?.limit, 390, 'Member activity cap wrong');
  pass('Each member reads only their own total and category limits');

  const attemptOverride = await api(`${tripEndpoint}/personal`, {
    token: memberToken, method: 'PATCH',
    body: { total_budget: 1220, categories: [{ id: 'activities', limit: 410 }], user_id: ownerId },
  });
  expectStatus(attemptOverride, 200, 'Self-only personal budget patch');
  const ownerStillOwn = await api(tripEndpoint, { token: ownerToken });
  expectStatus(ownerStillOwn, 200, 'Owner after malicious personal patch');
  assert.equal(ownerStillOwn.body?.total_budget, 650);
  pass('Member cannot alter the organizer limit by passing a foreign user_id');

  const ownerMarker = `qa-own-budget-owner-${randomUUID()}`;
  const memberMarker = `qa-own-budget-member-${randomUUID()}`;
  for (const [token, title, amount] of [[ownerToken, ownerMarker, 21], [memberToken, memberMarker, 37]]) {
    const createdExpense = await api(`${tripEndpoint}/expenses`, {
      method: 'POST', token, body: { title, amount, currency: 'BYN', category_id: 'activities' },
    });
    expectStatus(createdExpense, 201, 'Own expense create');
    assert.ok(createdExpense.body?.id, 'Missing new expense id');
    created.push({ id: createdExpense.body.id, token });
  }
  pass('Organizer and member can independently create their own expenses');

  const [viewA, viewB] = await Promise.all([
    api(tripEndpoint, { token: ownerToken }), api(tripEndpoint, { token: memberToken }),
  ]);
  expectStatus(viewA, 200, 'Organizer personalized ledger');
  expectStatus(viewB, 200, 'Member personalized ledger');
  assert.ok(viewA.body.expenses.some((x) => x.title === ownerMarker));
  assert.ok(viewB.body.expenses.some((x) => x.title === memberMarker));
  assert.ok(!viewA.body.expenses.some((x) => x.title === memberMarker));
  assert.ok(!viewB.body.expenses.some((x) => x.title === ownerMarker));
  assert.ok(viewA.body.expenses.every((x) => x.paid_by === ownerId));
  assert.ok(viewB.body.expenses.every((x) => x.paid_by === memberId));
  pass('GET budget never exposes another member’s manual expense');

  const otherPayer = await api(`${tripEndpoint}/expenses`, {
    method: 'POST', token: memberToken,
    body: { title: 'qa-attempt-foreign-payer', amount: 3, paid_by: ownerId, category_id: 'activities' },
  });
  expectStatus(otherPayer, 403, 'Record another payer');
  const otherSplit = await api(`${tripEndpoint}/expenses`, {
    method: 'POST', token: memberToken,
    body: { title: 'qa-attempt-foreign-split', amount: 4, split_with: [ownerId], category_id: 'activities' },
  });
  expectStatus(otherSplit, 403, 'Assign expense to another member');
  pass('API rejects forged payer and forged expense participants');

  const ownerExpenseId = created[0].id;
  const memberExpenseId = created[1].id;
  expectStatus(await api(`${tripEndpoint}/expenses/${ownerExpenseId}`, {
    method: 'PATCH', token: memberToken, body: { title: 'unauthorized change' },
  }), 403, 'Member editing organizer expense');
  expectStatus(await api(`${tripEndpoint}/expenses/${ownerExpenseId}`, {
    method: 'DELETE', token: memberToken,
  }), 403, 'Member deleting organizer expense');
  expectStatus(await api(`${tripEndpoint}/expenses/${memberExpenseId}`, {
    method: 'PATCH', token: ownerToken, body: { amount: 700 },
  }), 403, 'Organizer editing member expense');
  pass('Both organizer and member are forbidden to edit/delete foreign manual expenses');

  expectStatus(await api(tripEndpoint, { method: 'PATCH', token: memberToken, body: {} }), 403,
    'Member modifying shared budget');
  const organizerPatch = await api(tripEndpoint, { method: 'PATCH', token: ownerToken, body: {} });
  expectStatus(organizerPatch, 200, 'Organizer shared-budget patch');
  assert.equal(organizerPatch.body?.ok, true);
  assert.equal(organizerPatch.body?.expenses, undefined, 'Shared expense ledger leaked via PATCH');
  assert.equal(organizerPatch.body?.participant_totals, undefined, 'Other members totals leaked via PATCH');
  pass('PATCH shared budget leaks no expense ledger or participant totals');

  console.log(`\nPERSONAL BUDGET API QA PASSED: ${completed} checks`);
} finally {
  try { await cleanup(); } finally { await pool.end(); }
}
