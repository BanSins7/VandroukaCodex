import "server-only";
import { executeHogQL } from "./posthog-query";

export type ProductAnalytics = {
  status: "configured" | "unavailable" | "not-configured";
  notice: string;
  activity?: { dau: number; wau: number; mau: number; visitors: number };
  funnel?: Array<{ event: string; users: number }>;
  retention?: { d1: number | null; d7: number | null; d30: number | null };
  sources?: Array<{ source: string; users: number }>;
  updatedAt?: string;
};

const cache = new Map<string, { expires: number; value: ProductAnalytics }>();

function configured() {
  return Boolean(
    process.env.POSTHOG_PROJECT_ID?.trim() &&
      process.env.POSTHOG_PERSONAL_API_KEY?.trim() &&
      process.env.POSTHOG_APP_HOST?.trim(),
  );
}

async function hogql(query: string): Promise<{ results?: unknown[][] }> {
  return executeHogQL({
    host: process.env.POSTHOG_APP_HOST!,
    projectId: process.env.POSTHOG_PROJECT_ID!,
    personalApiKey: process.env.POSTHOG_PERSONAL_API_KEY!,
  }, query);
}

function rangeDays(range: string): number | null {
  if (range === "all") return null;
  return ({ "7d": 7, "30d": 30, "90d": 90, "365d": 365 } as Record<string, number>)[range] ?? 30;
}

export async function loadProductAnalytics(range: string): Promise<ProductAnalytics> {
  if (!configured()) {
    return { status: "not-configured", notice: "PostHog не настроен; операционные данные доступны ниже." };
  }
  const key = range;
  const cached = cache.get(key);
  if (cached && cached.expires > Date.now()) return cached.value;

  const days = rangeDays(range);
  try {
    const activityWhere = days === null ? "" : `WHERE timestamp >= now() - INTERVAL ${Math.max(days, 30)} DAY`;
    const visitorCondition = days === null ? "1 = 1" : `timestamp >= now() - INTERVAL ${days} DAY`;
    const rangeEventCondition = days === null ? "" : `timestamp >= now() - INTERVAL ${days} DAY AND `;
    const [activityResponse, funnelResponse, sourceResponse, retentionResponse] = await Promise.all([
      hogql(`SELECT
        uniqIf(distinct_id, timestamp >= now() - INTERVAL 1 DAY) AS dau,
        uniqIf(distinct_id, timestamp >= now() - INTERVAL 7 DAY) AS wau,
        uniqIf(distinct_id, timestamp >= now() - INTERVAL 30 DAY) AS mau,
        uniqIf(distinct_id, ${visitorCondition}) AS visitors
      FROM events
      ${activityWhere}`),
      hogql(`SELECT
          countIf(landing_at IS NOT NULL) AS landing,
          countIf(signup_at > landing_at) AS signup,
          countIf(onboarding_at > signup_at AND signup_at > landing_at) AS onboarding,
          countIf(trip_at > onboarding_at AND onboarding_at > signup_at AND signup_at > landing_at) AS trip
        FROM (
          SELECT distinct_id,
            minIf(timestamp, event = 'landing_page_viewed') AS landing_at,
            minIf(timestamp, event = 'signup_completed') AS signup_at,
            minIf(timestamp, event = 'onboarding_completed') AS onboarding_at,
            minIf(timestamp, event = 'trip_created') AS trip_at
          FROM events
          WHERE ${rangeEventCondition}event IN ('landing_page_viewed','signup_completed','onboarding_completed','trip_created')
          GROUP BY distinct_id
        )`),
      hogql(`SELECT coalesce(properties.acquisition_source, 'unknown') AS source, uniq(distinct_id) AS users
        FROM events
        WHERE ${rangeEventCondition}event = 'landing_page_viewed'
        GROUP BY source ORDER BY users DESC LIMIT 8`),
      hogql(`SELECT
          round(100 * uniqIf(e.distinct_id, dateDiff('day', s.signup_at, e.timestamp) = 1) / nullIf(uniq(s.distinct_id), 0), 1) AS d1,
          round(100 * uniqIf(e.distinct_id, dateDiff('day', s.signup_at, e.timestamp) = 7) / nullIf(uniq(s.distinct_id), 0), 1) AS d7,
          round(100 * uniqIf(e.distinct_id, dateDiff('day', s.signup_at, e.timestamp) = 30) / nullIf(uniq(s.distinct_id), 0), 1) AS d30
        FROM (
          SELECT distinct_id, min(timestamp) AS signup_at
          FROM events
          WHERE event = 'signup_completed'${days === null ? "" : ` AND timestamp >= now() - INTERVAL ${days} DAY`}
          GROUP BY distinct_id
        ) AS s
        LEFT JOIN events AS e ON e.distinct_id = s.distinct_id
          AND e.timestamp > s.signup_at AND e.timestamp <= s.signup_at + INTERVAL 31 DAY`),
    ]);

    const activityRow = activityResponse.results?.[0] ?? [];
    const funnelRow = funnelResponse.results?.[0] ?? [];
    const retentionRow = retentionResponse.results?.[0] ?? [];
    const funnelOrder = ["landing_page_viewed", "signup_completed", "onboarding_completed", "trip_created"];
    const value: ProductAnalytics = {
      status: "configured",
      notice: "Только пользователи, согласившиеся на аналитику.",
      activity: {
        dau: Number(activityRow[0] ?? 0),
        wau: Number(activityRow[1] ?? 0),
        mau: Number(activityRow[2] ?? 0),
        visitors: Number(activityRow[3] ?? 0),
      },
      funnel: funnelOrder.map((event, index) => ({ event, users: Number(funnelRow[index] ?? 0) })),
      retention: {
        d1: retentionRow[0] == null ? null : Number(retentionRow[0]),
        d7: retentionRow[1] == null ? null : Number(retentionRow[1]),
        d30: retentionRow[2] == null ? null : Number(retentionRow[2]),
      },
      sources: (sourceResponse.results ?? []).map((row) => ({ source: String(row[0] ?? "unknown"), users: Number(row[1] ?? 0) })),
      updatedAt: new Date().toISOString(),
    };
    cache.set(key, { expires: Date.now() + 300_000, value });
    return value;
  } catch (error) {
    console.warn("[admin/posthog] query unavailable", error instanceof Error ? error.message : error);
    const value: ProductAnalytics = {
      status: "unavailable",
      notice: "PostHog временно недоступен; данные PostgreSQL продолжают работать.",
    };
    cache.set(key, { expires: Date.now() + 30_000, value });
    return value;
  }
}
