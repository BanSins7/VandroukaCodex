import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Trend } from 'k6/metrics';

const APP = (__ENV.APP_URL || 'http://localhost:3000').replace(/\/$/, '');
const USERS = Math.max(1, Number(__ENV.USERS || 500));

const failures = new Rate('frontend_diag_failures');
const server5xx = new Rate('frontend_diag_5xx');

const rootLatency = new Trend('latency_front_root', true);
const catalogLatency = new Trend('latency_front_catalog', true);
const eventsLatency = new Trend('latency_front_events', true);
const aboutLatency = new Trend('latency_front_about', true);
const privacyLatency = new Trend('latency_front_privacy', true);
const termsLatency = new Trend('latency_front_terms', true);

const endpoints = [
  { name: 'root', path: '/', trend: rootLatency },
  { name: 'catalog', path: '/catalog', trend: catalogLatency },
  { name: 'events', path: '/events', trend: eventsLatency },
  { name: 'about', path: '/about', trend: aboutLatency },
  { name: 'privacy', path: '/privacy', trend: privacyLatency },
  { name: 'terms', path: '/terms', trend: termsLatency },
];

export const options = {
  scenarios: {
    frontend_diagnostic: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '30s', target: Math.max(1, Math.round(USERS * 0.2)) },
        { duration: '30s', target: Math.max(1, Math.round(USERS * 0.5)) },
        { duration: '30s', target: USERS },
        { duration: '3m', target: USERS },
        { duration: '30s', target: 0 },
      ],
      gracefulRampDown: '15s',
      gracefulStop: '15s',
    },
  },
  thresholds: {
    checks: ['rate>0.99'],
    frontend_diag_failures: ['rate<0.01'],
    frontend_diag_5xx: ['rate<0.005'],
    latency_front_root: ['p(95)<2500'],
    latency_front_catalog: ['p(95)<2500'],
    latency_front_events: ['p(95)<2500'],
    latency_front_about: ['p(95)<2500'],
    latency_front_privacy: ['p(95)<2500'],
    latency_front_terms: ['p(95)<2500'],
  },
  userAgent: 'BELTRIP-Frontend-Diagnostic/k6',
};

function pick() {
  return endpoints[Math.floor(Math.random() * endpoints.length)];
}

export function setup() {
  for (const ep of endpoints) {
    const res = http.get(`${APP}${ep.path}`, {
      timeout: '10s',
      tags: { endpoint: ep.name, phase: 'preflight' },
    });
    if (res.status < 200 || res.status >= 400) {
      throw new Error(`Preflight failed for ${ep.name}: HTTP ${res.status}`);
    }
  }
}

export default function () {
  const ep = pick();
  const res = http.get(`${APP}${ep.path}`, {
    timeout: '10s',
    tags: { endpoint: ep.name },
  });

  ep.trend.add(res.timings.duration);
  failures.add(!(res.status >= 200 && res.status < 400), { endpoint: ep.name });
  server5xx.add(res.status >= 500, { endpoint: ep.name });

  check(res, {
    [`${ep.name}: status 2xx/3xx`]: (r) => r.status >= 200 && r.status < 400,
  });

  sleep(0.5 + Math.random());
}

function fmt(metric) {
  if (!metric || !metric.values) return 'n/a';
  const v = metric.values;
  const n = (x) => typeof x === 'number' ? `${x.toFixed(1)} ms` : 'n/a';
  return `avg=${n(v.avg)} med=${n(v.med)} p90=${n(v['p(90)'])} p95=${n(v['p(95)'])} max=${n(v.max)}`;
}

export function handleSummary(data) {
  const m = data.metrics || {};
  const text = [
    '',
    'BELTRIP frontend diagnostic',
    `/:        ${fmt(m.latency_front_root)}`,
    `/catalog: ${fmt(m.latency_front_catalog)}`,
    `/events:  ${fmt(m.latency_front_events)}`,
    `/about:   ${fmt(m.latency_front_about)}`,
    `/privacy: ${fmt(m.latency_front_privacy)}`,
    `/terms:   ${fmt(m.latency_front_terms)}`,
    '',
    'Full JSON: qa-frontend-diagnostic.json',
    '',
  ].join('\n');

  return {
    stdout: text,
    'qa-frontend-diagnostic.json': JSON.stringify(data, null, 2),
  };
}
