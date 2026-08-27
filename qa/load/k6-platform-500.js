import http from 'k6/http';
import ws from 'k6/ws';
import { check, group, sleep } from 'k6';
import { Rate, Trend } from 'k6/metrics';

const APP = (__ENV.APP_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');
const BACKEND = (__ENV.BACKEND_URL || 'http://127.0.0.1:4000').replace(/\/$/, '');
function positiveInt(raw, fallback) {
  const value = Number(raw);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

const MAX_USERS = positiveInt(__ENV.MAX_USERS, 500);
const requestedWsUsers = Number(__ENV.WS_USERS || 0);
const WS_USERS = Number.isInteger(requestedWsUsers) && requestedWsUsers >= 0
  ? Math.min(MAX_USERS, requestedWsUsers)
  : 0;
const HTTP_USERS = Math.max(0, MAX_USERS - WS_USERS);
const HOLD = __ENV.HOLD || '5m';
const WS_HOLD_SECONDS = Math.max(15, Number(__ENV.WS_HOLD_SECONDS || 60));

const server5xx = new Rate('server_5xx');
const functionalFailure = new Rate('functional_failure');
const frontendLatency = new Trend('frontend_latency', true);
const publicApiLatency = new Trend('public_api_latency', true);
const authApiLatency = new Trend('auth_api_latency', true);
const wsConnectMs = new Trend('ws_connect_ms', true);

let authUsers = [];
if (__ENV.AUTH_USERS_FILE) {
  try {
    const raw = open(__ENV.AUTH_USERS_FILE);
    // Windows PowerShell 5.1 often writes UTF-8 with BOM. Accept both the
    // Unicode BOM and the three-character mojibake form, and also accept a
    // single auth object for convenience.
    const clean = raw
      .replace(/^\uFEFF/, '')
      .replace(/^\u00EF\u00BB\u00BF/, '');
    const parsed = JSON.parse(clean);
    authUsers = Array.isArray(parsed)
      ? parsed
      : (parsed && typeof parsed === 'object' ? [parsed] : []);
  } catch (error) {
    throw new Error(`Cannot parse AUTH_USERS_FILE: ${error}`);
  }
}
if (!authUsers.length && __ENV.AUTH_TOKEN) {
  authUsers = [{ accessToken: __ENV.AUTH_TOKEN, tripId: __ENV.AUTH_TRIP_ID || "" }];
}

function scaledStages(users) {
  const at = (ratio) => Math.max(1, Math.round(users * ratio));
  return [
    { duration: '1m', target: at(0.05) },
    { duration: '2m', target: at(0.20) },
    { duration: '2m', target: at(0.50) },
    { duration: '3m', target: users },
    { duration: HOLD, target: users },
    { duration: '2m', target: 0 },
  ];
}

const scenarios = {};
if (HTTP_USERS > 0) {
  scenarios.http_users = {
    executor: 'ramping-vus',
    exec: 'httpUser',
    startVUs: 0,
    gracefulRampDown: '30s',
    stages: scaledStages(HTTP_USERS),
  };
}
if (WS_USERS > 0) {
  const wsGracefulRampDown = `${Math.ceil(WS_HOLD_SECONDS + 15)}s`;
  const wsGracefulStop = `${Math.ceil(WS_HOLD_SECONDS + 30)}s`;
  scenarios.ws_users = {
    executor: 'ramping-vus',
    exec: 'wsUser',
    startVUs: 0,
    gracefulRampDown: wsGracefulRampDown,
    gracefulStop: wsGracefulStop,
    stages: scaledStages(WS_USERS),
  };
}

export const options = {
  scenarios,
  thresholds: {
    checks: ['rate>0.99'],
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<2000', 'p(99)<5000'],
    server_5xx: ['rate<0.005'],
    functional_failure: ['rate<0.01'],
    frontend_latency: ['p(95)<2500'],
    public_api_latency: ['p(95)<1500'],
    auth_api_latency: ['p(95)<2000'],
    ws_connect_ms: ['p(95)<2000'],
  },
  userAgent: 'BELTRIP-QA500/k6',
};

const frontendPaths = ['/', '/catalog', '/events', '/about', '/privacy', '/terms'];
const publicApiPaths = [
  '/api/health',
  '/api/cms/site-content?locale=ru',
  '/api/cms/events',
  '/api/locations/catalog?limit=24',
];

function randomItem(values) {
  return values[Math.floor(Math.random() * values.length)];
}

function userForVu() {
  if (!authUsers.length) return null;
  return authUsers[(__VU - 1) % authUsers.length] || null;
}

function record(res, trend, label) {
  trend.add(res.timings.duration, { endpoint: label });
  const is5xx = res.status >= 500;
  server5xx.add(is5xx, { endpoint: label });
  const ok = res.status >= 200 && res.status < 400;
  functionalFailure.add(!ok, { endpoint: label });
  check(res, {
    [`${label} status < 400`]: (r) => r.status >= 200 && r.status < 400,
  });
}

export function setup() {
  const app = http.get(`${APP}/`, { timeout: '10s', tags: { kind: 'preflight' } });
  const api = http.get(`${BACKEND}/api/health`, { timeout: '10s', tags: { kind: 'preflight' } });
  if (app.status >= 500 || api.status >= 500 || api.status === 0) {
    throw new Error(`Preflight failed: app=${app.status} backend=${api.status}`);
  }
  if (WS_USERS > 0 && !authUsers.some((u) => u && u.accessToken && u.tripId)) {
    throw new Error('WS_USERS > 0 requires AUTH_USERS_FILE entries with accessToken and tripId');
  }
  return { startedAt: new Date().toISOString() };
}

export function httpUser() {
  group('public navigation', () => {
    const pagePath = randomItem(frontendPaths);
    const page = http.get(`${APP}${pagePath}`, {
      timeout: '10s',
      tags: { kind: 'frontend', endpoint: pagePath },
    });
    record(page, frontendLatency, `frontend:${pagePath}`);

    const apiPath = randomItem(publicApiPaths);
    const apiRes = http.get(`${BACKEND}${apiPath}`, {
      timeout: '10s',
      tags: { kind: 'public-api', endpoint: apiPath.split('?')[0] },
    });
    record(apiRes, publicApiLatency, `public:${apiPath.split('?')[0]}`);
  });

  const authUser = userForVu();
  if (authUser?.accessToken) {
    group('authenticated read', () => {
      const headers = { Authorization: `Bearer ${authUser.accessToken}` };
      const endpoints = ['/api/profile', '/api/trips', '/api/notifications/unread-count'];
      const path = randomItem(endpoints);
      const res = http.get(`${BACKEND}${path}`, {
        headers,
        timeout: '10s',
        tags: { kind: 'auth-api', endpoint: path },
      });
      record(res, authApiLatency, `auth:${path}`);
    });
  }

  // Human-like pacing prevents the test from degenerating into an unrealistic
  // tight-loop request benchmark while 500 virtual users remain concurrent.
  sleep(0.8 + Math.random() * 2.2);
}

function wsBase() {
  if (__ENV.WS_URL) return __ENV.WS_URL.replace(/\/$/, '');
  return BACKEND.replace(/^http:/, 'ws:').replace(/^https:/, 'wss:') + '/ws';
}

export function wsUser() {
  const authUser = userForVu();
  if (!authUser?.accessToken || !authUser?.tripId) {
    functionalFailure.add(true, { endpoint: 'ws-config' });
    sleep(1);
    return;
  }

  const url = `${wsBase()}?token=${encodeURIComponent(authUser.accessToken)}&tripId=${encodeURIComponent(authUser.tripId)}`;
  const started = Date.now();
  const response = ws.connect(url, { tags: { kind: 'websocket' } }, (socket) => {
    let opened = false;
    socket.on('open', () => {
      opened = true;
      wsConnectMs.add(Date.now() - started);
      check(true, { 'websocket opened': (v) => v === true });

      // Legacy k6/ws Socket has setInterval()/setTimeout(), but no
      // Socket.clearInterval(). Intervals are active only while the
      // connection is open and are discarded when socket.close() ends it.
      socket.setInterval(() => {
        socket.send(JSON.stringify({ type: 'ping' }));
      }, 20_000);

      socket.setTimeout(() => {
        socket.close();
      }, WS_HOLD_SECONDS * 1000);
    });
    socket.on('message', (message) => {
      if (typeof message === 'string' && message.includes('access_revoked')) {
        functionalFailure.add(true, { endpoint: 'ws-access' });
      }
    });
    socket.on('error', (event) => {
      let message = '';
      try {
        message = event && typeof event.error === 'function'
          ? String(event.error())
          : String(event || '');
      } catch (_) {
        message = '';
      }
      // k6/ws may emit this as part of a normal client-initiated close.
      if (!message.includes('websocket: close sent')) {
        functionalFailure.add(true, { endpoint: 'ws' });
      }
    });
    socket.on('close', () => {
      if (!opened) functionalFailure.add(true, { endpoint: 'ws-open' });
    });
  });
  const handshakeOk = Boolean(response && response.status === 101);
  functionalFailure.add(!handshakeOk, { endpoint: 'ws-handshake' });
  check(response, { 'websocket handshake 101': (r) => r && r.status === 101 });
  sleep(0.2 + Math.random() * 0.8);
}

export function handleSummary(data) {
  const json = JSON.stringify(data, null, 2);
  return {
    stdout: `\nBELTRIP QA500 complete. Full metrics: qa500-summary.json\n`,
    'qa500-summary.json': json,
  };
}
