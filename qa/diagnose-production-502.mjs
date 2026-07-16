import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const urls = [
  "https://beltripplanner.com/",
  "https://beltripplanner.com/ru/auth",
  "https://beltripplanner.com/api/health",
  "https://beltripplanner.com/api/auth/session",
  "https://beltripplanner.com/sw.js",
  "https://beltripplanner.com/_next/static/chunks/1255-b8cf77ab14370e57.js",
];

async function probe(url) {
  const started = Date.now();
  try {
    const response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(20_000) });
    const body = await response.text();
    return {
      url,
      method: "GET",
      status: response.status,
      durationMs: Date.now() - started,
      headers: Object.fromEntries([...response.headers.entries()].filter(([key]) => !/cookie|authorization|token/i.test(key))),
      bodyPreview: body.slice(0, 500),
    };
  } catch (error) {
    return {
      url,
      method: "GET",
      status: "NETWORK_ERROR",
      durationMs: Date.now() - started,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

const results = [];
for (const url of urls) results.push(await probe(url));

const all502 = results.every((item) => item.status === 502);
const landingOk = results.find((item) => item.url === "https://beltripplanner.com/")?.status === 200;
const expressOk = results.find((item) => item.url === "https://beltripplanner.com/api/health")?.status === 200;
const nextBroken = results.some((item) => /\/ru\/auth|\/api\/auth\/session|_next\/static/.test(item.url) && item.status === 502);
const conclusion = landingOk && expressOk && nextBroken
  ? "server landing and Express are reachable; Next frontend/Auth upstream is unavailable or misrouted"
  : all502
  ? "nginx is reachable, but frontend/API/static upstream is unavailable or misrouted"
  : "mixed failure; inspect per-URL status";

const artifactsDir = resolve("qa", "artifacts", `production-502-${new Date().toISOString().replace(/[:.]/g, "-")}`);
mkdirSync(artifactsDir, { recursive: true });
writeFileSync(resolve(artifactsDir, "production-502.json"), JSON.stringify({ conclusion, results }, null, 2), "utf8");

console.log(conclusion);
for (const result of results) console.log(`${result.status} ${result.method} ${result.url}`);
console.log(`Artifacts: ${artifactsDir}`);
if (all502) process.exit(2);
