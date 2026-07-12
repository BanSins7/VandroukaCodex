import jwt, { type SignOptions } from "jsonwebtoken";
import { randomUUID } from "node:crypto";
import { requireEnv } from "../env.js";

const SECRET: string = requireEnv("JWT_SECRET");
const ACCESS_TTL = (process.env.JWT_ACCESS_TTL ?? "15m") as SignOptions["expiresIn"];
const REFRESH_TTL = (process.env.JWT_REFRESH_TTL ?? "30d") as SignOptions["expiresIn"];

export interface AccessPayload {
  sub: string;
  email: string;
  name: string;
}

export function signAccess(payload: AccessPayload): string {
  return jwt.sign(payload, SECRET, { expiresIn: ACCESS_TTL });
}

export function signRefresh(payload: { sub: string }): string {
  return jwt.sign(payload, SECRET, { expiresIn: REFRESH_TTL, jwtid: randomUUID() });
}

export function verifyAccess(token: string): AccessPayload | null {
  try {
    const decoded = jwt.verify(token, SECRET) as AccessPayload;
    return decoded;
  } catch {
    return null;
  }
}

export function verifyRefresh(token: string): { sub: string } | null {
  try {
    return jwt.verify(token, SECRET) as { sub: string };
  } catch {
    return null;
  }
}

export function refreshExpiryDate(): string {
  const days = 30;
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}
