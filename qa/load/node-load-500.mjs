import { performance } from 'node:perf_hooks';
import fs from 'node:fs';

const APP = (process.env.APP_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');
const BACKEND = (process.env.BACKEND_URL || 'http://127.0.0.1:4000').replace(/\/$/, '');
function positiveNumber(raw, fallback, minimum = 1) {
  const value = Number(raw);
  return Number.isFinite(value) && value >= minimum ? value : fallback;
}

const CONCURRENCY = Math.floor(positiveNumber(process.env.MAX_USERS, 500, 1));
const DURATION_SECONDS = positiveNumber(process.env.DURATION_SECONDS, 120, 10);
const TIMEOUT_MS = positiveNumber(process.env.REQUEST_TIMEOUT_MS, 10000, 1000);
const AUTH_TOKEN = process.env.AUTH_TOKEN || '';

const pages = ['/', '/catalog', '/events', '/about', '/privacy', '/terms'];
const publicApis = ['/api/health', '/api/cms/site-content?locale=ru', '/api/cms/events', '/api/locations/catalog?limit=24'];
const authApis = ['/api/profile', '/api/trips', '/api/notifications/unread-count'];

const latencies = [];
let requests = 0;
let failures = 0;
let server5xx = 0;
let active = 0;
let maxActive = 0;
const startedAt = Date.now();
const stopAt = startedAt + DURATION_SECONDS * 1000;

function pick(list) { return list[Math.floor(Math.random() * list.length)]; }
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function request(url, headers = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const start = performance.now();
  active += 1;
  maxActive = Math.max(maxActive, active);
  try {
    const res = await fetch(url, { headers: { 'User-Agent': 'BELTRIP-QA500/node', ...headers }, signal: controller.signal, redirect: 'follow' });
    const ms = performance.now() - start;
    latencies.push(ms);
    requests += 1;
    if (res.status >= 500) server5xx += 1;
    if (res.status < 200 || res.status >= 400) failures += 1;
    await res.arrayBuffer();
  } catch {
    latencies.push(performance.now() - start);
    requests += 1;
    failures += 1;
  } finally {
    active -= 1;
    clearTimeout(timer);
  }
}

async function userLoop(id) {
  while (Date.now() < stopAt) {
    await request(`${APP}${pick(pages)}`);
    await request(`${BACKEND}${pick(publicApis)}`);
    if (AUTH_TOKEN && id % 2 === 0) {
      await request(`${BACKEND}${pick(authApis)}`, { Authorization: `Bearer ${AUTH_TOKEN}` });
    }
    await sleep(800 + Math.floor(Math.random() * 2200));
  }
}

function percentile(values, p) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
}

console.log(`[qa500-node] target app=${APP} backend=${BACKEND} users=${CONCURRENCY} duration=${DURATION_SECONDS}s`);
await Promise.all(Array.from({ length: CONCURRENCY }, (_, i) => userLoop(i + 1)));

const summary = {
  app: APP,
  backend: BACKEND,
  users: CONCURRENCY,
  durationSeconds: (Date.now() - startedAt) / 1000,
  requests,
  failureRate: requests ? failures / requests : 1,
  server5xxRate: requests ? server5xx / requests : 1,
  latencyMs: { p50: percentile(latencies, 50), p95: percentile(latencies, 95), p99: percentile(latencies, 99), max: Math.max(0, ...latencies) },
  maxInFlightRequests: maxActive,
};
fs.writeFileSync('qa500-node-summary.json', JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary, null, 2));

const pass = summary.failureRate < 0.01 && summary.server5xxRate < 0.005 && summary.latencyMs.p95 < 2000 && summary.latencyMs.p99 < 5000;
if (!pass) process.exitCode = 2;
