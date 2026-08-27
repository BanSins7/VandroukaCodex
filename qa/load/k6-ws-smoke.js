import ws from 'k6/ws';
import { check } from 'k6';
import { Rate, Trend } from 'k6/metrics';

const BACKEND = (__ENV.BACKEND_URL || 'http://127.0.0.1:4000').replace(/\/$/, '');
const WS_URL = (__ENV.WS_URL || BACKEND.replace(/^http:/, 'ws:').replace(/^https:/, 'wss:') + '/ws').replace(/\/$/, '');

const raw = open(__ENV.AUTH_USERS_FILE || './qa/load/auth-users.local.json')
  .replace(/^\uFEFF/, '')
  .replace(/^\u00EF\u00BB\u00BF/, '');
const parsed = JSON.parse(raw);
const users = Array.isArray(parsed) ? parsed : [parsed];

const failures = new Rate('ws_smoke_failures');
const connectMs = new Trend('ws_smoke_connect_ms', true);

export const options = {
  scenarios: {
    ws_smoke: {
      executor: 'constant-vus',
      vus: Math.max(1, Number(__ENV.WS_SMOKE_USERS || 5)),
      duration: __ENV.WS_SMOKE_DURATION || '45s',
      exec: 'wsSmoke',
    },
  },
  thresholds: {
    checks: ['rate>0.99'],
    ws_smoke_failures: ['rate<0.01'],
    ws_smoke_connect_ms: ['p(95)<2000'],
  },
};

function userForVu() {
  return users[(__VU - 1) % users.length];
}

export function wsSmoke() {
  const user = userForVu();
  if (!user || !user.accessToken || !user.tripId) {
    failures.add(true);
    throw new Error('AUTH_USERS_FILE must contain accessToken and tripId');
  }

  const url = `${WS_URL}?token=${encodeURIComponent(user.accessToken)}&tripId=${encodeURIComponent(user.tripId)}`;
  const started = Date.now();
  let opened = false;

  const response = ws.connect(url, { tags: { kind: 'ws-smoke' } }, (socket) => {
    socket.on('open', () => {
      opened = true;
      connectMs.add(Date.now() - started);
      socket.setInterval(() => {
        socket.send(JSON.stringify({ type: 'ping' }));
      }, 5_000);
      socket.setTimeout(() => socket.close(), 20_000);
    });

    socket.on('message', (message) => {
      if (typeof message === 'string' && message.includes('access_revoked')) {
        failures.add(true);
      }
    });

    socket.on('error', (event) => {
      let message = '';
      try {
        message = event && typeof event.error === 'function'
          ? String(event.error())
          : String(event || '');
      } catch (_) {}
      if (!message.includes('websocket: close sent')) {
        failures.add(true);
      }
    });

    socket.on('close', () => {
      if (!opened) failures.add(true);
    });
  });

  const ok = Boolean(response && response.status === 101 && opened);
  failures.add(!ok);
  check(response, {
    'websocket handshake 101': (r) => r && r.status === 101,
    'websocket opened': () => opened,
  });
}
