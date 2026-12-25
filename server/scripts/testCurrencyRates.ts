/**
 * One set of exchange rates for the API and the browser.
 * Needs DATABASE_URL of a migrated, disposable database.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";

process.env.JWT_SECRET ??= "currency-rates-test-secret-0123456789abc";
process.env.SERVICE_TOKEN ??= "currency-rates-test-token-0123456789abc";

const { conversionStamp, convertCurrency, currencyRates, loadStoredCurrencyRates, parseCurrencyFeed, storeCurrencyRates } =
  await import("../src/lib/currency.js");
const { createApp } = await import("../src/app.js");
const { syncParticipantTransportCostsToBudget, syncRouteEntryFeesToBudget } = await import("../src/trips/budgetSync.js");
const { pool, query, queryOne } = await import("../src/db.js");

const feed = (rates: Record<string, unknown>, date: unknown = "2026-12-24") => ({ date, eur: rates });
const good = { usd: 1.17, byn: 3.4, rub: 92.5, eur: 1 };

assert.deepEqual(parseCurrencyFeed(feed(good)), { date: "2026-12-24", rates: { EUR: 1, USD: 1.17, BYN: 3.4, RUB: 92.5 } });
for (const broken of [
  null,
  {},
  "text",
  feed(good, "yesterday"),
  feed({ ...good, byn: undefined }),
  feed({ ...good, byn: "3.4" }),
  feed({ ...good, usd: 0 }),
  feed({ ...good, rub: 9250 }),
]) {
  assert.equal(parseCurrencyFeed(broken), null, JSON.stringify(broken));
}

const saved = await query<{ currency: string }>("SELECT * FROM currency_rates");
const tripId = randomUUID();
const userId = randomUUID();
const server = http.createServer(createApp(["http://localhost:3000"]));
await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));

try {
  await query("DELETE FROM currency_rates");
  await loadStoredCurrencyRates();
  assert.equal(currencyRates().source, "static-config-v1");
  assert.equal(convertCurrency(100, "EUR", "BYN"), 352);
  assert.equal(convertCurrency(12.345, "BYN", "BYN"), 12.345);

  await storeCurrencyRates(parseCurrencyFeed(feed(good))!);
  await loadStoredCurrencyRates();
  assert.equal(convertCurrency(100, "EUR", "BYN"), 340);
  assert.deepEqual(conversionStamp(), { source: "currency-api", date: "2026-12-24" });

  const response = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/currency-rates`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    base: "EUR",
    rates: { EUR: 1, USD: 1.17, BYN: 3.4, RUB: 92.5 },
    date: "2026-12-24",
    source: "currency-api",
  });

  // A ticket price in the budget keeps its amount when only the rate moves.
  await query("INSERT INTO users (id, email, password_hash, name) VALUES ($1, $2, 'x', 'Rates')", [userId, `${userId}@example.test`]);
  await query("INSERT INTO trips (id, owner_id, name, description, currency) VALUES ($1, $2, 'rates', '', 'EUR')", [tripId, userId]);
  await query("INSERT INTO trip_members (trip_id, user_id, role, status) VALUES ($1, $2, 'organizer', 'ready')", [tripId, userId]);
  const place = await queryOne<{ id: string }>(
    `INSERT INTO location_catalog (id, name_key, name, description_key, description, category, rating, price, duration, image, lat, lng, entry_fee,
                                   entry_fee_source_reference, content_status, is_active)
     VALUES ($1, 'k', 'Paid place', 'k', 'd', 'culture', 0, '', '', '', 53.9, 27.5, 34, 'ticket office', 'published', true) RETURNING id`,
    [`rates-${tripId}`]
  );
  await query(
    `INSERT INTO trip_location_selections (selection_id, trip_id, catalog_location_id, added_by, position, lat, lng, name)
     VALUES ($1, $2, $3, $4, 0, 53.9, 27.5, 'Paid place')`,
    [randomUUID(), tripId, place!.id, userId]
  );
  const expense = () =>
    queryOne<{ amount: string; currency: string; conversion_source: string; revision: number }>(
      "SELECT amount, currency, conversion_source, revision FROM budget_expenses WHERE trip_id = $1",
      [tripId]
    );
  await syncRouteEntryFeesToBudget(tripId, "EUR");
  const first = await expense();
  assert.equal(Number(first!.amount), 10);
  await storeCurrencyRates(parseCurrencyFeed(feed({ ...good, byn: 3.9 }, "2026-12-25"))!);
  await loadStoredCurrencyRates();
  await syncRouteEntryFeesToBudget(tripId, "EUR");
  assert.deepEqual(await expense(), first);
  await syncRouteEntryFeesToBudget(tripId, "BYN");
  assert.equal(Number((await expense())!.amount), 34);
  await syncParticipantTransportCostsToBudget(tripId, "BYN");

  console.log("Currency rates: all assertions passed");
} finally {
  await pool.query("DELETE FROM trips WHERE id = $1::text", [tripId]);
  await pool.query("DELETE FROM location_catalog WHERE id = $1", [`rates-${tripId}`]);
  await pool.query("DELETE FROM users WHERE id = $1::text", [userId]);
  await pool.query("DELETE FROM currency_rates");
  for (const row of saved) {
    await pool.query("INSERT INTO currency_rates SELECT * FROM jsonb_populate_record(NULL::currency_rates, $1::jsonb)", [JSON.stringify(row)]);
  }
  server.close();
  server.closeAllConnections();
  await pool.end();
}
