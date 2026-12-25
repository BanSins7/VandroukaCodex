import { AsyncLocalStorage } from "node:async_hooks";
import pg from "pg";

const { Pool } = pg;

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("[env] DATABASE_URL is required");
}

function positiveInt(name: string, fallback: number): number {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`[env] ${name} must be a positive integer`);
  }
  return parsed;
}

export const pool = new Pool({
  connectionString,
  max: positiveInt("DB_POOL_MAX", 20),
  idleTimeoutMillis: positiveInt("DB_POOL_IDLE_TIMEOUT_MS", 30_000),
  connectionTimeoutMillis: positiveInt("DB_POOL_CONNECTION_TIMEOUT_MS", 5_000),
});

pool.on("error", (err) => {
  console.error("[db] unexpected pool error", err);
});

export type DbClient = pg.PoolClient;

/** Set only inside runInTransaction; cleared when the transaction ends. */
const transactionScope = new AsyncLocalStorage<{ client: DbClient | null }>();

function executor(): Pick<DbClient, "query"> {
  return transactionScope.getStore()?.client ?? pool;
}

export async function query<T extends Record<string, unknown> = Record<string, unknown>>(
  text: string,
  params?: unknown[]
): Promise<T[]> {
  const result = await executor().query(text, params);
  return result.rows as T[];
}

export async function queryOne<T extends Record<string, unknown> = Record<string, unknown>>(
  text: string,
  params?: unknown[]
): Promise<T | undefined> {
  const rows = await query<T>(text, params);
  return rows[0];
}

export async function execute(text: string, params?: unknown[]): Promise<number> {
  const result = await executor().query(text, params);
  return result.rowCount ?? 0;
}

async function withSavepoint<T>(client: DbClient, fn: (client: DbClient) => Promise<T>): Promise<T> {
  await client.query("SAVEPOINT nested_transaction");
  try {
    const result = await fn(client);
    await client.query("RELEASE SAVEPOINT nested_transaction");
    return result;
  } catch (err) {
    await client.query("ROLLBACK TO SAVEPOINT nested_transaction").catch(() => undefined);
    throw err;
  }
}

/** Statements run on the given client. Inside runInTransaction it becomes a nested step. */
export async function withTransaction<T>(fn: (client: DbClient) => Promise<T>): Promise<T> {
  const outer = transactionScope.getStore()?.client;
  if (outer) return withSavepoint(outer, fn);

  const client = await pool.connect();
  let broken: Error | undefined;
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    // A failed ROLLBACK means the connection is unusable: drop it from the pool
    // and still report the original error.
    await client.query("ROLLBACK").catch((rollbackError: unknown) => {
      broken = rollbackError instanceof Error ? rollbackError : new Error(String(rollbackError));
    });
    throw err;
  } finally {
    client.release(broken);
  }
}

/**
 * Like withTransaction, but `query`, `queryOne`, `execute` and nested
 * transactions called from `fn` also belong to it. Use it when one user action
 * changes several sections through shared helpers. Send notifications after it
 * returns, and do not start work inside that outlives it.
 */
export async function runInTransaction<T>(fn: (client: DbClient) => Promise<T>): Promise<T> {
  return withTransaction(async (client) => {
    if (transactionScope.getStore()?.client) return fn(client);
    const scope: { client: DbClient | null } = { client };
    try {
      return await transactionScope.run(scope, () => fn(client));
    } finally {
      scope.client = null;
    }
  });
}

/**
 * Serialises changes of one trip's route, calendar, bookings and budget.
 * Take it first in the transaction, before any other row of the trip.
 */
export async function lockTrip(client: DbClient, tripId: string): Promise<boolean> {
  const locked = await client.query("SELECT id FROM trips WHERE id = $1 FOR NO KEY UPDATE", [tripId]);
  return (locked.rowCount ?? 0) > 0;
}

export async function clientQuery<T extends Record<string, unknown>>(
  client: DbClient,
  text: string,
  params?: unknown[]
): Promise<T[]> {
  const result = await client.query(text, params);
  return result.rows as T[];
}
