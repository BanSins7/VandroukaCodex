import express, { type ErrorRequestHandler, type RequestHandler } from "express";
import { ZodError } from "zod";

/** PostgreSQL codes raised by a malformed value in the request, not by a server fault. */
const INVALID_VALUE_PG_CODES = new Set([
  "22P02", // invalid text representation (uuid, integer, json...)
  "22P05", // untranslatable character
  "22021", // character not in repertoire (NUL byte)
  "22003", // numeric value out of range
  "22007", // invalid datetime format
  "22008", // datetime field overflow
]);

/** Express 5 leaves req.body undefined without a body; handlers expect an object. */
export function jsonBody(limit: string): RequestHandler[] {
  return [
    express.json({ limit }),
    (req, _res, next) => {
      req.body ??= {};
      next();
    },
  ];
}

/** Rejects paths and queries that PostgreSQL text cannot hold or that cannot be decoded. */
export const rejectMalformedUrl: RequestHandler = (req, res, next) => {
  try {
    const decoded = decodeURIComponent(req.originalUrl.split("?", 1)[0]!);
    if (!decoded.includes("\0") && !/%00/i.test(req.originalUrl)) return next();
  } catch {
    // Falls through to the same answer as a NUL byte.
  }
  res.status(400).json({ error: "Invalid query", code: "INVALID_URL" });
};

function errorField(err: unknown, field: string): unknown {
  return typeof err === "object" && err !== null ? (err as Record<string, unknown>)[field] : undefined;
}

export function clientErrorStatus(err: unknown): number | null {
  if (err instanceof ZodError) return 400;
  const code = errorField(err, "code");
  if (typeof code === "string" && INVALID_VALUE_PG_CODES.has(code)) return 400;
  // body-parser and router errors carry their own 4xx status.
  const status = errorField(err, "status") ?? errorField(err, "statusCode");
  if (typeof status === "number" && status >= 400 && status < 500 && errorField(err, "expose") !== false) return status;
  return null;
}

/** Single place where every rejected or thrown route handler ends up. */
export const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = clientErrorStatus(err);
  if (status === 413 && req.originalUrl.startsWith("/api/guest-planner")) {
    res.status(413).json({ error: "GUEST_PLANNER_PAYLOAD_TOO_LARGE" });
    return;
  }
  if (status) {
    // Database and schema errors may also point at our own bug, so keep a trace of them.
    if (err instanceof ZodError || typeof errorField(err, "severity") === "string") {
      console.warn(`[error] ${req.method} ${req.path} rejected as invalid input:`, err instanceof Error ? err.message : err);
    }
    res.status(status).json({ error: "Invalid payload", code: status === 413 ? "PAYLOAD_TOO_LARGE" : "INVALID_REQUEST" });
    return;
  }
  console.error(`[error] ${req.method} ${req.path}`, err);
  const production = (process.env.APP_ENV || process.env.NODE_ENV) === "production";
  const message = production ? "Internal server error" : err instanceof Error ? err.message : "Internal error";
  res.status(500).json({ error: message });
};
