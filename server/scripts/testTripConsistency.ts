/**
 * A booking, its budget expense and its calendar event change together, and
 * simultaneous edits of one trip do not lose each other.
 * Needs DATABASE_URL of a migrated, disposable database.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";

process.env.JWT_SECRET ??= "trip-consistency-test-secret-0123456789";
process.env.SERVICE_TOKEN ??= "trip-consistency-test-token-0123456789";

const { createApp } = await import("../src/app.js");
const { signAccess } = await import("../src/auth/jwt.js");
const { pool, query, queryOne, runInTransaction } = await import("../src/db.js");

const server = http.createServer(createApp(["http://localhost:3000"]));
await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/trips`;

const tripId = randomUUID();
const neighbourTripId = randomUUID();
const users = Array.from({ length: 6 }, () => randomUUID());
const [owner] = users as [string, ...string[]];

type Reply = { status: number; body: any };
async function call(user: string, method: string, path: string, body?: unknown, trip = tripId): Promise<Reply> {
  const response = await fetch(`${base}/${trip}${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${signAccess({ sub: user, email: `${user}@example.test` } as Parameters<typeof signAccess>[0])}`,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: await response.json().catch(() => null) };
}

const booking = (title: string, amount: number, status = "confirmed") => ({
  type: "hotel",
  category: "accommodation",
  title,
  amount,
  currency: "BYN",
  status,
  details: { date: "2027-05-11" },
});

/** What the three places say about one booking. */
async function mirror(bookingId: string) {
  const [stored, expenses, events] = await Promise.all([
    queryOne<{ status: string; amount: string }>("SELECT status, amount FROM trip_bookings WHERE id = $1", [bookingId]),
    query<{ amount: string }>("SELECT amount FROM budget_expenses WHERE trip_id = $1 AND id LIKE $2", [tripId, `%${bookingId}%`]),
    query<{ id: string }>("SELECT id FROM calendar_events WHERE trip_id = $1 AND id = $2", [tripId, `cal-booking-${tripId}-${bookingId}`]),
  ]);
  return {
    booking: stored ? `${stored.status} ${Number(stored.amount)}` : null,
    budget: expenses.map((row) => Number(row.amount)),
    calendar: events.length,
  };
}

let passed = 0;
async function check(name: string, body: () => Promise<void>) {
  await body();
  passed += 1;
  console.log(`PASS ${name}`);
}

try {
  for (const [index, id] of users.entries()) {
    await query(
      `INSERT INTO users (id, email, password_hash, name, is_verified, qa_paid_override)
       VALUES ($1, $2, 'not-a-login-hash', $3, true, true)`,
      [id, `${id}@example.test`, `Member ${index}`]
    );
  }
  for (const id of [tripId, neighbourTripId]) {
    await query(
      `INSERT INTO trips (id, owner_id, name, description, workspace_mode, group_status, currency, start_date, end_date)
       VALUES ($1, $2, 'consistency', '', 'group', 'active', 'BYN', '2027-05-10', '2027-05-14')`,
      [id, owner]
    );
    await query("INSERT INTO trip_members (trip_id, user_id, role, status) VALUES ($1, $2, 'organizer', 'ready')", [id, owner]);
  }
  for (const id of users.slice(1)) {
    await query("INSERT INTO trip_members (trip_id, user_id, role, status) VALUES ($1, $2, 'member', 'ready')", [tripId, id]);
  }

  await check("a booking is mirrored through its whole life", async () => {
    const created = await call(owner, "POST", "/bookings", booking("Hotel", 100, "pending"));
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const id = created.body.id as string;
    assert.deepEqual(await mirror(id), { booking: "pending 100", budget: [], calendar: 0 });

    assert.equal((await call(owner, "PATCH", `/bookings/${id}`, { status: "confirmed" })).status, 200);
    assert.deepEqual(await mirror(id), { booking: "confirmed 100", budget: [100], calendar: 1 });

    assert.equal((await call(owner, "PATCH", `/bookings/${id}`, { amount: 140 })).status, 200);
    assert.deepEqual(await mirror(id), { booking: "confirmed 140", budget: [140], calendar: 1 });

    assert.equal((await call(owner, "PATCH", `/bookings/${id}`, { status: "cancelled" })).status, 200);
    assert.deepEqual(await mirror(id), { booking: "cancelled 140", budget: [], calendar: 0 });

    assert.equal((await call(owner, "PATCH", `/bookings/${id}`, { status: "confirmed" })).status, 200);
    assert.equal((await call(owner, "DELETE", `/bookings/${id}`)).status, 204);
    assert.deepEqual(await mirror(id), { booking: null, budget: [], calendar: 0 });
  });

  await check("a failure in the calendar undoes the booking and the budget", async () => {
    const kept = (await call(owner, "POST", "/bookings", booking("Kept", 70))).body.id as string;
    const before = await queryOne<{ n: string }>("SELECT count(*) AS n FROM trip_bookings WHERE trip_id = $1", [tripId]);
    await pool.query(`
      CREATE FUNCTION test_fail_calendar() RETURNS trigger LANGUAGE plpgsql AS
        $$ BEGIN IF NEW.trip_id::text = '${tripId}' THEN RAISE EXCEPTION 'calendar is broken'; END IF; RETURN NEW; END $$;
      CREATE TRIGGER test_fail_calendar BEFORE INSERT ON calendar_events FOR EACH ROW EXECUTE FUNCTION test_fail_calendar()`);
    const log = console.error;
    console.error = () => {};
    try {
      assert.equal((await call(owner, "POST", "/bookings", booking("Lost", 50))).status, 500);
      assert.equal((await call(owner, "PATCH", `/bookings/${kept}`, { amount: 999 })).status, 500);
    } finally {
      console.error = log;
      await pool.query("DROP TRIGGER test_fail_calendar ON calendar_events; DROP FUNCTION test_fail_calendar()");
    }
    const after = await queryOne<{ n: string }>("SELECT count(*) AS n FROM trip_bookings WHERE trip_id = $1", [tripId]);
    assert.equal(after!.n, before!.n);
    assert.deepEqual(await mirror(kept), { booking: "confirmed 70", budget: [70], calendar: 1 });
    assert.equal((await call(owner, "DELETE", `/bookings/${kept}`)).status, 204);
  });

  await check("simultaneous bookings all reach the budget and the calendar", async () => {
    const replies = await Promise.all(users.map((user, index) => call(user, "POST", "/bookings", booking(`Room ${index}`, 10 + index))));
    assert.deepEqual(replies.map((reply) => reply.status), users.map(() => 201));
    for (const [index, reply] of replies.entries()) {
      assert.deepEqual(await mirror(reply.body.id), { booking: `confirmed ${10 + index}`, budget: [10 + index], calendar: 1 });
    }
  });

  await check("reading the budget from several devices keeps it unchanged", async () => {
    const snapshot = () =>
      query("SELECT id, amount, revision FROM budget_expenses WHERE trip_id = $1 ORDER BY id", [tripId]);
    await call(owner, "GET", "/budget");
    const before = await snapshot();
    const replies = await Promise.all(users.flatMap((user) => [call(user, "GET", "/budget"), call(user, "GET", "/budget")]));
    assert.ok(replies.every((reply) => reply.status === 200));
    assert.deepEqual(await snapshot(), before);
  });

  await check("places ticked at the same moment are all kept", async () => {
    const places = Array.from({ length: 6 }, (_, index) => `place-${index}`);
    const replies = await Promise.all(
      users.flatMap((user) =>
        places.map((activityId) => call(user, "PATCH", "/route/selections", { activityId, selected: true }))
      )
    );
    assert.ok(replies.every((reply) => reply.status === 200));
    const row = await queryOne<{ route_json: { memberSelections: Record<string, string[]> } }>(
      "SELECT route_json FROM trips WHERE id = $1",
      [tripId]
    );
    for (const user of users) assert.deepEqual([...row!.route_json.memberSelections[user]!].sort(), places);
    await call(owner, "PATCH", "/route/selections", { activityId: "place-0", selected: false });
    const next = await queryOne<{ route_json: { memberSelections: Record<string, string[]> } }>(
      "SELECT route_json FROM trips WHERE id = $1",
      [tripId]
    );
    assert.equal(next!.route_json.memberSelections[owner]!.length, 5);
  });

  await check("two trips can visit the same paid place", async () => {
    const placeId = `consistency-${tripId}`;
    await query(
      `INSERT INTO location_catalog (id, name_key, name, name_ru, description_key, description, category, rating, price, duration,
                                     image, lat, lng, entry_fee, entry_fee_source_reference, content_status, is_active)
       VALUES ($1, 'k', 'Paid place', 'Paid place', 'k', 'd', 'culture', 0, '', '', '', 53.9, 27.5, 34, 'ticket office', 'published', true)`,
      [placeId]
    );
    try {
      for (const trip of [tripId, neighbourTripId]) {
        await query(
          `INSERT INTO trip_location_selections (selection_id, trip_id, catalog_location_id, added_by, position, lat, lng, name)
           VALUES ($1, $2, $3, $4, 0, 53.9, 27.5, 'Paid place')`,
          [randomUUID(), trip, placeId, owner]
        );
      }
      // A row from before the trip became part of the id is updated in place.
      await query(
        `INSERT INTO budget_expenses (id, trip_id, category_id, title, amount, currency, paid_by, source_kind, source_id)
         VALUES ('route-fee-' || $1, $2, 'activities', 'old', 1, 'BYN', $3, 'activity', 'route-fee-' || $1)`,
        [placeId, tripId, owner]
      );
      for (const trip of [tripId, neighbourTripId]) {
        const reply = await call(owner, "GET", "/budget", undefined, trip);
        assert.equal(reply.status, 200, JSON.stringify(reply.body));
        const people = trip === tripId ? users.length : 1;
        const fees = await query<{ amount: string }>(
          "SELECT amount FROM budget_expenses WHERE trip_id = $1 AND source_kind = 'activity' AND source_id = $2",
          [trip, placeId]
        );
        assert.deepEqual(fees.map((fee) => Number(fee.amount)), [34 * people]);
      }
    } finally {
      await query("DELETE FROM trip_location_selections WHERE catalog_location_id = $1", [placeId]);
      await query("DELETE FROM budget_expenses WHERE source_id = $1", [placeId]);
      await query("DELETE FROM location_catalog WHERE id = $1", [placeId]);
    }
  });

  await check("a nested failure can be handled without losing the outer transaction", async () => {
    await runInTransaction(async (client) => {
      await query("UPDATE trips SET note = 'outer' WHERE id = $1", [tripId]);
      await runInTransaction(async () => {
        await query("UPDATE trips SET note = 'inner' WHERE id = $1", [tripId]);
        throw new Error("inner failed");
      }).catch(() => undefined);
      const row = await client.query<{ note: string }>("SELECT note FROM trips WHERE id = $1", [tripId]);
      assert.equal(row.rows[0]!.note, "outer");
    });
    assert.equal((await queryOne<{ note: string }>("SELECT note FROM trips WHERE id = $1", [tripId]))!.note, "outer");
  });

  console.log(`${passed} passed`);
} finally {
  await pool.query("DELETE FROM trips WHERE id = ANY($1::text[])", [[tripId, neighbourTripId]]);
  await pool.query("DELETE FROM users WHERE id = ANY($1::text[])", [users]);
  server.close();
  server.closeAllConnections();
  await pool.end();
}
