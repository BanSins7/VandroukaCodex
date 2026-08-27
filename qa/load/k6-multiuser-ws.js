import ws from 'k6/ws';
import { check } from 'k6';
import { Rate, Trend } from 'k6/metrics';

const BACKEND = (__ENV.BACKEND_URL || 'http://127.0.0.1:4000').replace(/\/$/, '');
const WS_URL = (__ENV.WS_URL || BACKEND.replace(/^http:/, 'ws:').replace(/^https:/, 'wss:') + '/ws').replace(/\/$/, '');
const USERS = Math.max(1, Number(__ENV.USERS || 100));

const raw = open(__ENV.AUTH_USERS_FILE || './auth-users.multi.local.json')
  .replace(/^\uFEFF/, '')
  .replace(/^\u00EF\u00BB\u00BF/, '');
const parsed = JSON.parse(raw);
const allUsers = Array.isArray(parsed) ? parsed : [parsed];
if (allUsers.length < USERS) throw new Error(`Fixture has ${allUsers.length} users but USERS=${USERS}`);
const users = allUsers.slice(0, USERS);

const failures = new Rate('multi_ws_failures');
const connectMs = new Trend('multi_ws_connect_ms', true);

export const options = {
  scenarios: {
    multi_ws: {
      executor: 'per-vu-iterations',
      vus: USERS,
      iterations: 1,
      maxDuration: __ENV.WS_MAX_DURATION || '90s',
      exec: 'multiWs',
      gracefulStop: '30s',
    },
  },
  thresholds: {
    checks: ['rate>0.99'],
    multi_ws_failures: ['rate<0.01'],
    multi_ws_connect_ms: ['p(95)<2000'],
  },
};

export function multiWs() {
  const user = users[(__VU - 1) % users.length];
  const url = `${WS_URL}?token=${encodeURIComponent(user.accessToken)}&tripId=${encodeURIComponent(user.tripId)}`;
  const started = Date.now();
  let opened = false;

  const response = ws.connect(url, { tags: { kind: 'multi-user-ws' } }, (socket) => {
    socket.on('open', () => {
      opened = true;
      connectMs.add(Date.now() - started);
      socket.setInterval(() => socket.send(JSON.stringify({ type: 'ping' })), 10_000);
      socket.setTimeout(() => socket.close(), 45_000);
    });

    socket.on('message', (message) => {
      if (typeof message === 'string' && message.includes('access_revoked')) {
        failures.add(true);
      }
    });

    socket.on('error', (event) => {
      let message = '';
      try {
        message = event && typeof event.error === 'function' ? String(event.error()) : String(event || '');
      } catch (_) {}
      if (!message.includes('websocket: close sent')) failures.add(true);
    });

    socket.on('close', () => {
      if (!opened) failures.add(true);
    });
  });

  const ok = Boolean(response && response.status === 101 && opened);
  failures.add(!ok);
  check(response, {
    'multi-user websocket handshake 101': (r) => r && r.status === 101,
    'multi-user websocket opened': () => opened,
  });
}
