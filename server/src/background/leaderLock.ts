import { pool } from "../db.js";

const WORKER_LOCK_KEY = "vandrouka_background_worker";
const RETRY_MS = 2_000;

/**
 * Only one worker may run at a time, however many web processes are started.
 * The lock belongs to the database session, so it is released when the holder dies.
 */
export async function acquireWorkerLock(onLost: (err: Error) => void): Promise<() => Promise<void>> {
  const client = await pool.connect();
  client.on("error", onLost);
  let announced = false;
  for (;;) {
    const result = await client.query<{ locked: boolean }>(
      "SELECT pg_try_advisory_lock(hashtext($1)) AS locked",
      [WORKER_LOCK_KEY]
    );
    if (result.rows[0]?.locked) break;
    if (!announced) {
      console.log("[worker] another worker is active; waiting to take over");
      announced = true;
    }
    await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
  }
  return async () => {
    client.off("error", onLost);
    client.release(true);
  };
}
