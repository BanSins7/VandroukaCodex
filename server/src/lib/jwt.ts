import jwt from "jsonwebtoken";
import { v4 as uuidv4 } from "uuid";
import { query, queryOne } from "../db/pool";

const ACCESS_SECRET = process.env.JWT_SECRET!;
const REFRESH_SECRET = process.env.JWT_REFRESH_SECRET!;
const ACCESS_EXPIRES = process.env.JWT_ACCESS_EXPIRES ?? "15m";
const REFRESH_EXPIRES = process.env.JWT_REFRESH_EXPIRES ?? "30d";

export interface JwtPayload {
  sub: string;   // user id
  email: string;
  iat?: number;
  exp?: number;
}

export function signAccessToken(payload: Omit<JwtPayload, "iat" | "exp">): string {
  return jwt.sign(payload, ACCESS_SECRET, { expiresIn: ACCESS_EXPIRES } as any);
}

export function signRefreshToken(payload: Omit<JwtPayload, "iat" | "exp">): string {
  return jwt.sign(payload, REFRESH_SECRET, { expiresIn: REFRESH_EXPIRES } as any);
}

export function verifyAccessToken(token: string): JwtPayload {
  return jwt.verify(token, ACCESS_SECRET) as JwtPayload;
}

export function verifyRefreshToken(token: string): JwtPayload {
  return jwt.verify(token, REFRESH_SECRET) as JwtPayload;
}

/** Сохраняем refresh token в БД */
export async function saveRefreshToken(userId: string, token: string): Promise<void> {
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + 30);
  await query(
    `INSERT INTO refresh_tokens (user_id, token, expires_at) VALUES ($1, $2, $3)`,
    [userId, token, expiresAt]
  );
}

/** Проверяем refresh token в БД и удаляем (rotation) */
export async function rotateRefreshToken(
  oldToken: string
): Promise<{ userId: string; email: string } | null> {
  const row = await queryOne<{ user_id: string; expires_at: Date; email: string }>(
    `SELECT rt.user_id, rt.expires_at, u.email
     FROM refresh_tokens rt
     JOIN users u ON u.id = rt.user_id
     WHERE rt.token = $1`,
    [oldToken]
  );
  if (!row) return null;
  if (new Date() > row.expires_at) {
    await query(`DELETE FROM refresh_tokens WHERE token = $1`, [oldToken]);
    return null;
  }
  // Удаляем старый токен (rotation)
  await query(`DELETE FROM refresh_tokens WHERE token = $1`, [oldToken]);
  return { userId: row.user_id, email: row.email };
}

/** Удаляем все refresh токены пользователя (logout all) */
export async function revokeAllTokens(userId: string): Promise<void> {
  await query(`DELETE FROM refresh_tokens WHERE user_id = $1`, [userId]);
}
