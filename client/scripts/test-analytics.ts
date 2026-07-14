import assert from "node:assert/strict";
import { safeUrl, sanitizeAnalyticsProperties } from "../src/analytics/privacy";
import { executeHogQL } from "../src/admin/posthog-query";

Object.assign(globalThis, { window: { location: { origin: "https://beltripplanner.com" } } });
assert.deepEqual(sanitizeAnalyticsProperties({ step: "budget", email: "hidden", nested: { token: "hidden", count: 2 } }), { step: "budget", nested: { count: 2 } });
assert.equal(safeUrl("https://beltripplanner.com/reset?token=secret&campaign=spring"), "https://beltripplanner.com/reset?campaign=spring");

const config = { host: "https://eu.posthog.com", projectId: "1", personalApiKey: "phx_test" };
const successFetch = async () => new Response(JSON.stringify({ results: [[7]] }), { status: 200 });
assert.deepEqual(await executeHogQL(config, "SELECT 7", successFetch as typeof fetch, 50), { results: [[7]] });

await assert.rejects(
  executeHogQL(config, "SELECT 1", (async () => new Response("error", { status: 503 })) as typeof fetch, 50),
  /PostHog 503/,
);
await assert.rejects(
  executeHogQL(config, "SELECT 1", ((_, init) => new Promise((_, reject) => {
    init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
  })) as typeof fetch, 5),
  /Aborted/,
);
await assert.rejects(executeHogQL({ ...config, personalApiKey: "" }, "SELECT 1"), /not configured/);
console.log("analytics privacy checks passed");
