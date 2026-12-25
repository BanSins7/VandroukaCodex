import { createHash } from "node:crypto";
import type { RequestHandler } from "express";
import rateLimit from "express-rate-limit";
import { clientIpBucket, resolveClientIp } from "../lib/clientIp.js";
import type { AuthedRequest } from "./middleware.js";

const WINDOW_MS = 15 * 60 * 1000;
/** Browser suites sign in far more often than a person does; honoured in QA only. */
const qaAttempts = process.env.APP_ENV === "qa" ? Number(process.env.QA_AUTH_ATTEMPTS) : NaN;
export const AUTH_ATTEMPTS_PER_ACCOUNT = qaAttempts > 0 ? qaAttempts : 20;
export const AUTH_ATTEMPTS_PER_IP = qaAttempts > 0 ? qaAttempts : 100;

const sharedOptions = {
  windowMs: WINDOW_MS,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many attempts, try again later", code: "VERIFICATION_CODE_RATE_LIMITED" },
};

/** Mirrors the handlers: a signed-in user is the target even if the body names another email. */
function accountKey(req: AuthedRequest): string {
  if (req.user?.sub) return `user:${req.user.sub}`;
  const email: unknown = req.body?.email;
  if (typeof email !== "string") return "none";
  return `email:${createHash("sha256").update(email.trim().toLowerCase()).digest("hex")}`;
}

/** Caps one address that walks through many accounts. */
const perIp = rateLimit({
  ...sharedOptions,
  max: AUTH_ATTEMPTS_PER_IP,
  keyGenerator: (req) => clientIpBucket(resolveClientIp(req)),
});

/** Caps attempts on one account from one address without affecting other visitors. */
const perIpAndAccount = rateLimit({
  ...sharedOptions,
  max: AUTH_ATTEMPTS_PER_ACCOUNT,
  keyGenerator: (req) => `${clientIpBucket(resolveClientIp(req))}|${accountKey(req as AuthedRequest)}`,
});

/** Place after optionalAuth on routes that act on the signed-in user. */
export const authAttemptLimit: RequestHandler = (req, res, next) => {
  void perIp(req, res, (error?: unknown) => {
    if (error) return next(error);
    void perIpAndAccount(req, res, next);
  });
};
