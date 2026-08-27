import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Trend } from 'k6/metrics';

const BACKEND = (__ENV.BACKEND_URL || 'http://localhost:4000').replace(/\/$/, '');
const USERS = Math.max(1, Number(__ENV.USERS || 50));

const failures = new Rate('diagnostic_failures');
const server5xx = new Rate('diagnostic_5xx');

const healthLatency = new Trend('latency_health', true);
const siteContentLatency = new Trend('latency_site_content', true);
const eventsLatency = new Trend('latency_cms_events', true);
const catalogLatency = new Trend('latency_catalog', true);

const endpoints = [
  { name: 'health', path: '/api/health', trend: healthLatency },
  { name: 'site_content', path: '/api/cms/site-content?locale=ru', trend: siteContentLatency },
  { name: 'cms_events', path: '/api/cms/events', trend: eventsLatency },
  { name: 'catalog', path: '/api/locations/catalog?limit=24', trend: catalogLatency },
];

export const options = {
  scenarios: {
    public_api_diagnostic: {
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
    diagnostic_failures: ['rate<0.01'],
    diagnostic_5xx: ['rate<0.005'],
    latency_health: ['p(95)<500'],
    latency_site_content: ['p(95)<1500'],
    latency_cms_events: ['p(95)<1500'],
    latency_catalog: ['p(95)<1500'],
  },
  userAgent: 'BELTRIP-PublicAPI-Diagnostic/k6',
};

function pick() {
  return endpoints[Math.floor(Math.random() * endpoints.length)];
}

export function setup() {
  for (const ep of endpoints) {
    const res = http.get(`${BACKEND}${ep.path}`, {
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
  const res = http.get(`${BACKEND}${ep.path}`, {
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
    'BELTRIP public API diagnostic',
    `health:       ${fmt(m.latency_health)}`,
    `site-content: ${fmt(m.latency_site_content)}`,
    `cms-events:   ${fmt(m.latency_cms_events)}`,
    `catalog:      ${fmt(m.latency_catalog)}`,
    '',
    'Full JSON: qa-public-api-diagnostic.json',
    '',
  ].join('\n');

  return {
    stdout: text,
    'qa-public-api-diagnostic.json': JSON.stringify(data, null, 2),
  };
}
