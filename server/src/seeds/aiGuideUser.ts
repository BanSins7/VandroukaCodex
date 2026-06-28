import bcrypt from "bcryptjs";
import { query, queryOne } from "../db.js";
import {
  AI_GUIDE_USER_EMAIL,
  AI_GUIDE_USER_ID,
  AI_GUIDE_USER_NAME,
} from "../constants/aiGuide.js";

/** Alesya messages reference users(id) — ensure the internal AI account exists. */
export async function ensureAiGuideUser(): Promise<void> {
  const existing = await queryOne<{ id: string }>(
    "SELECT id FROM users WHERE id = $1 OR lower(email) = lower($2)",
    [AI_GUIDE_USER_ID, AI_GUIDE_USER_EMAIL]
  );
  if (existing) {
    await query(
      `UPDATE users SET name = $1, is_verified = true, updated_at = now() WHERE id = $2`,
      [AI_GUIDE_USER_NAME, existing.id]
    );
    return;
  }

  const hash = bcrypt.hashSync(`ai-guide-${AI_GUIDE_USER_ID}`, 10);
  await query(
    `INSERT INTO users (id, email, name, password_hash, is_verified, created_at, updated_at)
     VALUES ($1, $2, $3, $4, true, now(), now())`,
    [AI_GUIDE_USER_ID, AI_GUIDE_USER_EMAIL, AI_GUIDE_USER_NAME, hash]
  );
  console.log(`[seed] AI guide user ${AI_GUIDE_USER_NAME} (${AI_GUIDE_USER_ID}) ensured`);
}
