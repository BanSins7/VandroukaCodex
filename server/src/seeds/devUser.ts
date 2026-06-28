import { query, queryOne } from "../db.js";
import bcrypt from "bcryptjs";

export const SERAFIM_DEV_EMAIL = "bazykserafim@gmail.com";
export const SERAFIM_DEV_PASSWORD = "demo1234";

/** Ensure dev login works for the primary demo account. */
export async function ensureSerafimDevUser(): Promise<void> {
  const hash = bcrypt.hashSync(SERAFIM_DEV_PASSWORD, 10);
  const existing = await queryOne<{ id: string }>(
    "SELECT id FROM users WHERE lower(email) = lower($1)",
    [SERAFIM_DEV_EMAIL]
  );
  if (existing) {
    await query(
      `UPDATE users SET password_hash = $1, is_verified = true, profile_complete = true, onboarding_step = 5, updated_at = now()
       WHERE id = $2`,
      [hash, existing.id]
    );
    console.log(`[seed] dev user ${SERAFIM_DEV_EMAIL} password synced`);
    return;
  }

  await query(
    `INSERT INTO users (id, email, name, password_hash, is_verified, created_at, updated_at)
     VALUES (gen_random_uuid(), $1, 'Serafim', $2, true, now(), now())`,
    [SERAFIM_DEV_EMAIL, hash]
  );
  console.log(`[seed] dev user ${SERAFIM_DEV_EMAIL} created`);
}
