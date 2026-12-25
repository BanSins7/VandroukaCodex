import fs from "node:fs";
import path from "node:path";
import express, { type Express } from "express";
import cors from "cors";
import { authRouter } from "./auth/routes.js";
import { tripsRouter } from "./trips/routes/index.js";
import { catalogRouter } from "./trips/routes/locations.js";
import { internalRouter } from "./internal/routes.js";
import { geocodeRouter } from "./routes/geocode.js";
import { uploadsRouter } from "./routes/uploads.js";
import { contactRouter } from "./routes/contact.js";
import { partnerRequestsRouter } from "./routes/partnerRequests.js";
import { friendsRouter } from "./friends/routes.js";
import { profileRouter } from "./profile/routes.js";
import { newsRouter } from "./news/routes.js";
import { escortRouter } from "./routes/escort.js";
import { ragRouter } from "./rag/routes.js";
import { emailDeliveryStatus } from "./lib/email.js";
import { pool } from "./db.js";
import { guestPlannerRouter } from "./guestPlanner/routes.js";
import { transportRouter } from "./routes/transport.js";
import { notificationsRouter } from "./notifications/routes.js";
import { billingRouter } from "./billing/routes.js";
import { currencyRouter } from "./routes/currency.js";
import { deployRouter } from "./routes/deploy.js";
import { localizePublicApiErrors } from "./lib/publicApiLocalization.js";
import { errorHandler, jsonBody, rejectMalformedUrl } from "./lib/httpErrors.js";

const CONTENT_SECURITY_POLICY =
  "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://api-maps.yandex.ru https://yastatic.net; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: blob: https:; font-src 'self' data: https://fonts.gstatic.com; connect-src 'self' https: wss: ws:; frame-src 'self' https://yandex.ru https://*.yandex.ru https://yandex.com https://*.yandex.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self' https://accounts.google.com; upgrade-insecure-requests";

const readiness = async (_req: express.Request, res: express.Response) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    // pg supports per-query timeouts at runtime, although @types/pg does not
    // declare query_timeout in QueryConfig. Avoid excess-property checks by
    // passing the same runtime configuration as a named object.
    const readinessQuery = { text: "SELECT 1", query_timeout: 3000 };
    await pool.query(readinessQuery);
    res.json({ ok: true, database: "ready", email: emailDeliveryStatus() });
  } catch (err) {
    console.error("[health] PostgreSQL readiness failed:", err);
    res.status(503).json({ ok: false, database: "unavailable" });
  }
};

/** Builds the HTTP application without opening a port, so tests can mount it too. */
export function createApp(corsOrigins: string[]): Express {
  const uploadsRoot = path.resolve(process.cwd(), "uploads");
  fs.mkdirSync(path.join(uploadsRoot, "avatars"), { recursive: true });

  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", Number(process.env.TRUST_PROXY_HOPS ?? 1));
  // Express 5 defaults to the "simple" parser; keep the nested/array query format clients already use.
  app.set("query parser", "extended");
  app.use((_req, res, next) => {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(self)");
    res.setHeader("Content-Security-Policy", CONTENT_SECURITY_POLICY);
    next();
  });
  app.use(cors({ origin: corsOrigins, credentials: true }));
  app.use(rejectMalformedUrl);
  app.use("/api/guest-planner", jsonBody("32kb"), guestPlannerRouter);
  app.use(localizePublicApiErrors);
  app.use(jsonBody("5mb"));
  app.use("/uploads", express.static(uploadsRoot, { maxAge: "30d" }));

  app.get("/api/health/live", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true });
  });
  // Keep the legacy endpoint for existing deploy probes, but make it readiness-aware.
  app.get("/api/health/ready", readiness);
  app.get("/api/health", readiness);
  app.use("/api", deployRouter);
  app.use("/api/auth", authRouter);
  app.use("/api/trips", tripsRouter);
  app.use("/api/locations/catalog", catalogRouter);
  app.use("/api/internal", internalRouter);
  app.use("/api", geocodeRouter);
  app.use("/api/uploads", uploadsRouter);
  app.use("/api/contact", contactRouter);
  app.use("/api/partner-requests", partnerRequestsRouter);
  app.use("/api/friends", friendsRouter);
  app.use("/api/profile", profileRouter);
  app.use("/api/billing", billingRouter);
  app.use("/api/transport", transportRouter);
  app.use("/api/notifications", notificationsRouter);
  app.use("/api/news", newsRouter);
  app.use("/api/currency-rates", currencyRouter);
  app.use("/api/rag", ragRouter);
  app.use("/api/escort-requests", escortRouter);

  app.use((req, res) => {
    if (req.path.startsWith("/api") || req.path.startsWith("/uploads") || req.path.startsWith("/ws")) {
      res.status(404).json({ error: `Not found: ${req.method} ${req.path}` });
      return;
    }
    res.status(404).send("Not found");
  });
  app.use(errorHandler);
  return app;
}
