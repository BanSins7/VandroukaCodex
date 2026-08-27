import { query, queryOne } from "../db.js";
import bcrypt from "bcryptjs";

function devSeedConfig(): { email: string; password: string } | null {
  const mode = process.env.APP_ENV || process.env.NODE_ENV || "development";
  if (mode === "production") return null;
  if (process.env.ENABLE_DEV_USER_SEED !== "true") return null;

  const email = process.env.DEV_USER_EMAIL?.trim().toLowerCase();
  const password = process.env.DEV_USER_PASSWORD ?? "";
  if (!email || !/^\S+@\S+\.\S+$/.test(email)) {
    throw new Error("[env] DEV_USER_EMAIL is required when ENABLE_DEV_USER_SEED=true");
  }
  if (password.length < 8) {
    throw new Error("[env] DEV_USER_PASSWORD must contain at least 8 characters when ENABLE_DEV_USER_SEED=true");
  }
  return { email, password };
}

/**
 * Optional local developer account seed.
 * Disabled by default and always disabled in production.
 */
export async function ensureSerafimDevUser(): Promise<void> {
  const config = devSeedConfig();
  if (!config) return;

  const hash = bcrypt.hashSync(config.password, 10);
  const existing = await queryOne<{ id: string }>(
    "SELECT id FROM users WHERE lower(email) = lower($1)",
    [config.email]
  );

  if (existing) {
    await query(
      `UPDATE users SET password_hash = $1, is_verified = true, profile_complete = true,
         onboarding_step = GREATEST(COALESCE(onboarding_step, 0), 5), updated_at = now()
       WHERE id = $2`,
      [hash, existing.id]
    );
    console.log(`[dev-user] refreshed local developer account ${config.email}`);
    return;
  }

  await query(
    `INSERT INTO users (id, email, password_hash, name, is_verified, profile_complete, onboarding_step, created_at, updated_at)
     VALUES (gen_random_uuid(), $1, $2, 'Developer', true, true, 5, now(), now())`,
    [config.email, hash]
  );
  console.log(`[dev-user] created local developer account ${config.email}`);
}
