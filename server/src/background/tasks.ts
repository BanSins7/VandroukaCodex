import { runMigrations } from "../db/migrate.js";
import { seedLocationCatalog } from "../seeds/locationCatalog.js";
import { seedNewsArticles } from "../news/seed.js";
import { ensureSerafimDevUser } from "../seeds/devUser.js";
import { ensureAiGuideUser } from "../seeds/aiGuideUser.js";
import { seedCalendarsForRoutedTrips } from "../trips/calendarFromRoute.js";
import { backfillMissingRoutesFromSelections } from "../trips/routeFromSelections.js";
import { backfillAllSharedCounts } from "../friends/sharedCount.js";
import { startTripReminderScheduler } from "../notifications/tripReminders.js";
import { indexKnowledgeBase } from "../rag/indexer.js";
import { loadStoredCurrencyRates, startCurrencyRateDownloads } from "../lib/currency.js";
import { syncMissingCatalogPhotos } from "../catalog/photos.js";

const externalTasksDisabled =
  process.env.APP_ENV === "qa" && process.env.QA_DISABLE_EXTERNAL_STARTUP_TASKS === "true";

async function runTask(label: string, task: () => Promise<void>, options?: { critical?: boolean }) {
  try {
    await task();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const prefix = options?.critical ? "failed" : "skipped";
    console.warn(`[worker] ${label} ${prefix}: ${message}`);
    if (options?.critical) throw err;
  }
}

/** Schema, reference data and repairs. Every step is idempotent. */
export async function prepareDatabase(): Promise<void> {
  await runTask("migrations", runMigrations, { critical: true });
  await runTask("stored currency rates", loadStoredCurrencyRates);
  await runTask("location catalog seed", seedLocationCatalog);
  await runTask("news seed", seedNewsArticles);
  const runtimeMode = process.env.APP_ENV || process.env.NODE_ENV || "development";
  const devSeedEnabled = runtimeMode !== "production" && process.env.ENABLE_DEV_USER_SEED === "true";
  if (externalTasksDisabled || !devSeedEnabled) {
    console.log("[worker] developer user seed disabled");
  } else {
    await runTask("dev user seed", ensureSerafimDevUser, { critical: true });
  }
  await runTask("AI guide user seed", ensureAiGuideUser);
  await runTask("trip calendar backfill", seedCalendarsForRoutedTrips);
  await runTask("missing trip route backfill", backfillMissingRoutesFromSelections);
  await runTask("friends shared_count backfill", backfillAllSharedCounts);
}

async function syncCatalogPhotos(): Promise<void> {
  for (let round = 0; round < 20; round += 1) {
    const { imported } = await syncMissingCatalogPhotos({ limit: 12, concurrency: 3 });
    if (imported === 0) break;
  }
}

/** Reminders and currency rates run for the lifetime of the worker; indexing and photo sync run once. */
export function startBackgroundJobs(): void {
  startTripReminderScheduler();
  if (externalTasksDisabled) {
    console.log("[qa] external RAG indexing, catalog photo sync and currency download disabled");
    return;
  }
  startCurrencyRateDownloads();
  void runTask("knowledge index", async () => void (await indexKnowledgeBase()));
  void runTask("catalog photo sync", syncCatalogPhotos);
}
