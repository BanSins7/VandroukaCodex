import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";

const mode = process.env.APP_ENV || process.env.NODE_ENV || "development";
const envFile = mode === "production" ? ".env.production" : ".env.local";
const envPath = path.resolve(process.cwd(), envFile);

if (fs.existsSync(envPath)) {
  dotenv.config({ path: envPath, override: false });
} else {
  dotenv.config({ override: false });
}

export function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`[env] ${name} is required`);
  }
  return value;
}

export function validateServerEnv(): void {
  requireEnv("DATABASE_URL");
  requireEnv("JWT_SECRET");
  requireEnv("SERVICE_TOKEN");

  if (mode === "production") {
    requireEnv("FRONTEND_URL");
    requireEnv("CORS_ORIGIN");
    if (process.env.EMAIL_VERIFICATION_TEMPORARY_BYPASS === "true") {
      throw new Error("[env] EMAIL_VERIFICATION_TEMPORARY_BYPASS must be false in production");
    }
    if (process.env.ENABLE_DEV_USER_SEED === "true") {
      throw new Error("[env] ENABLE_DEV_USER_SEED must be false in production");
    }
  }
}
