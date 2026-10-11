import "./env.js";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { URL } from "node:url";
import express from "express";
import cors from "cors";
import { WebSocketServer } from "ws";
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
import { seedNewsArticles } from "./news/seed.js";
import { verifyAccess } from "./auth/jwt.js";
import { attachHandlers } from "./ws/handlers.js";
import { runMigrations } from "./db/migrate.js";
import { isTripMember } from "./trips/access.js";
import { seedLocationCatalog } from "./seeds/locationCatalog.js";
import { syncMissingCatalogPhotos } from "./catalog/photos.js";
import { ensureSerafimDevUser } from "./seeds/devUser.js";
import { ensureAiGuideUser } from "./seeds/aiGuideUser.js";
import { seedCalendarsForRoutedTrips } from "./trips/calendarFromRoute.js";
import { indexKnowledgeBase } from "./rag/indexer.js";
import { escortRouter } from "./routes/escort.js";
import { ragRouter } from "./rag/routes.js";
import { backfillAllSharedCounts } from "./friends/sharedCount.js";
import { validateServerEnv } from "./env.js";
import { emailDeliveryStatus, verifyEmailTransport } from "./lib/email.js";
import { pool } from "./db.js";
import { backfillMissingRoutesFromSelections } from "./trips/routeFromSelections.js";
import { guestPlannerRouter } from "./guestPlanner/routes.js";
import { transportRouter } from "./routes/transport.js";
import { notificationsRouter } from "./notifications/routes.js";
import { startTripReminderScheduler } from "./notifications/tripReminders.js";
import { billingRouter } from "./billing/routes.js";
import { deployRouter } from "./routes/deploy.js";
import { localizePublicApiErrors } from "./lib/publicApiLocalization.js";

const PORT = Number(process.env.PORT ?? 4000);
const qaExternalStartupDisabled = process.env.APP_ENV === "qa" && process.env.QA_DISABLE_EXTERNAL_STARTUP_TASKS === "true";
const CORS_ORIGIN = (process.env.CORS_ORIGIN ?? "http://localhost:3000")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const uploadsRoot = path.resolve(process.cwd(), "uploads");
fs.mkdirSync(path.join(uploadsRoot, "avatars"), { recursive: true });

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", Number(process.env.TRUST_PROXY_HOPS ?? 1));
app.use((_req, res, next) => {
  res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(self)");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://api-maps.yandex.ru https://yastatic.net; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: blob: https:; font-src 'self' data: https://fonts.gstatic.com; connect-src 'self' https: wss: ws:; frame-src 'self' https://yandex.ru https://*.yandex.ru https://yandex.com https://*.yandex.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self' https://accounts.google.com; upgrade-insecure-requests"
  );
  next();
});
app.use(cors({ origin: CORS_ORIGIN, credentials: true }));
app.use("/api/guest-planner", express.json({ limit: "32kb" }), guestPlannerRouter);
app.use(express.json({ limit: "5mb" }));
app.use(localizePublicApiErrors);
app.use("/uploads", express.static(uploadsRoot, { maxAge: "30d" }));

app.get("/api/health/live", (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({ ok: true });
});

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
app.use("/api/rag", ragRouter);

app.use("/api/escort-requests", escortRouter);


app.use((req, res) => {
  if (req.path.startsWith("/api") || req.path.startsWith("/uploads") || req.path.startsWith("/ws")) {
    res.status(404).json({ error: `Not found: ${req.method} ${req.path}` });
    return;
  }
  res.status(404).send("Not found");
});

app.use(
  (err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (
      typeof err === "object" && err !== null && "type" in err && err.type === "entity.too.large" &&
      _req.originalUrl.startsWith("/api/guest-planner")
    ) {
      res.status(413).json({ error: "GUEST_PLANNER_PAYLOAD_TOO_LARGE" });
      return;
    }
    console.error("[error]", err);
    const production = (process.env.APP_ENV || process.env.NODE_ENV) === "production";
    const message = production ? "Internal server error" : err instanceof Error ? err.message : "Internal error";
    res.status(500).json({ error: message });
  }
);

const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });

server.on("upgrade", async (request, socket, head) => {
  const url = new URL(request.url ?? "/", `http://${request.headers.host}`);
  if (url.pathname !== "/ws") {
    socket.destroy();
    return;
  }
  const token = url.searchParams.get("token");
  const tripId = url.searchParams.get("tripId");
  if (!token || !tripId) {
    socket.write("HTTP/1.1 400 Bad Request\r\n\r\n");
    socket.destroy();
    return;
  }
  const payload = verifyAccess(token);
  if (!payload) {
    socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
    socket.destroy();
    return;
  }

  try {
    const member = await isTripMember(tripId, payload.sub);
    if (!member) {
      socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }

    wss.handleUpgrade(request, socket, head, (ws) => {
      attachHandlers(ws, {
        ws,
        userId: payload.sub,
        userName: payload.name,
        tripId,
      });
    });
  } catch (err) {
    console.warn("[ws] upgrade authorization failed:", err instanceof Error ? err.message : err);
    if (!socket.destroyed) {
      socket.write("HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\nRetry-After: 5\r\n\r\n");
      socket.destroy();
    }
  }
});

async function runStartupTask(label: string, task: () => Promise<void>, options?: { critical?: boolean }) {
  try {
    await task();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const prefix = options?.critical ? "failed" : "skipped";
    console.warn(`[startup] ${label} ${prefix}: ${message}`);
    if (options?.critical) throw err;
  }
}

async function main() {
  validateServerEnv();
  const email = emailDeliveryStatus();
  console.log(`[email] provider=${email.provider} senderConfigured=${email.senderConfigured}`);
  if (process.env.EMAIL_VERIFICATION_TEMPORARY_BYPASS === "true") {
    console.warn("[security] TEMPORARY EMAIL VERIFICATION BYPASS ENABLED; disable after email transport activation");
  }
  if (email.configured && !(await verifyEmailTransport())) {
    console.warn("[email] provider configured but connection verification failed");
  }
  await runStartupTask("migrations", runMigrations, { critical: true });
  await runStartupTask("location catalog seed", seedLocationCatalog);
  await runStartupTask("news seed", seedNewsArticles);
  const runtimeMode = process.env.APP_ENV || process.env.NODE_ENV || "development";
  const devSeedEnabled = runtimeMode !== "production" && process.env.ENABLE_DEV_USER_SEED === "true";
  if (qaExternalStartupDisabled || !devSeedEnabled) {
    console.log("[startup] developer user seed disabled");
  } else {
    await runStartupTask("dev user seed", ensureSerafimDevUser, { critical: true });
  }
  await runStartupTask("AI guide user seed", ensureAiGuideUser);
  await runStartupTask("trip calendar backfill", seedCalendarsForRoutedTrips);
  await runStartupTask("missing trip route backfill", backfillMissingRoutesFromSelections);
  await runStartupTask("friends shared_count backfill", backfillAllSharedCounts);

  server.listen(PORT, () => {
    console.log(`[server] listening on :${PORT}`);
    console.log(`[server] REST /api/*  WS /ws  CORS ${CORS_ORIGIN.join(", ")}`);
    startTripReminderScheduler();
    if (qaExternalStartupDisabled) {
      console.log("[qa] external RAG indexing and catalog photo sync disabled");
      return;
    }
    void indexKnowledgeBase().catch((err) => {
      console.warn("[rag] initial index skipped:", err instanceof Error ? err.message : err);
    });
    void (async () => {
      let rounds = 0;
      while (rounds < 20) {
        const { imported } = await syncMissingCatalogPhotos({ limit: 12, concurrency: 3 });
        if (imported === 0) break;
        rounds += 1;
      }
    })().catch((err) => {
      console.warn("[catalog-photos] background sync skipped:", err instanceof Error ? err.message : err);
    });
  });
}

main().catch((err) => {
  console.error("[server] failed to start", err);
  process.exit(1);
});
