import "./env.js";
import http from "node:http";
import { createApp } from "./app.js";
import { startBackgroundWorker } from "./background/supervisor.js";
import { pool } from "./db.js";
import { waitForSchema } from "./db/migrate.js";
import { validateServerEnv } from "./env.js";
import { followStoredCurrencyRates } from "./lib/currency.js";
import { emailDeliveryStatus, verifyEmailTransport } from "./lib/email.js";
import { installProcessGuards } from "./lib/processGuards.js";
import { attachWebSocketServer } from "./ws/upgrade.js";

const PORT = Number(process.env.PORT ?? 4000);
const CORS_ORIGIN = (process.env.CORS_ORIGIN ?? "http://localhost:3000")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

/** Web process: HTTP API and trip WebSocket only. See worker.ts for everything else. */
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

  const server = http.createServer(createApp(CORS_ORIGIN));
  const wss = attachWebSocketServer(server);
  const worker = startBackgroundWorker();

  installProcessGuards("server", async () => {
    worker.stop();
    for (const client of wss.clients) client.terminate();
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
      server.closeIdleConnections();
    });
    await pool.end();
  });

  await waitForSchema();
  await followStoredCurrencyRates();
  server.listen(PORT, () => {
    console.log(`[server] listening on :${PORT}`);
    console.log(`[server] REST /api/*  WS /ws  CORS ${CORS_ORIGIN.join(", ")}`);
  });
}

main().catch((err) => {
  console.error("[server] failed to start", err);
  process.exit(1);
});
