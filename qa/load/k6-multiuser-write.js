import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Trend, Counter } from 'k6/metrics';

const BACKEND = (__ENV.BACKEND_URL || 'http://127.0.0.1:4000').replace(/\/$/, '');
const USERS = Math.max(1, Number(__ENV.USERS || 100));
const HOLD = __ENV.HOLD || '3m';

const raw = open(__ENV.AUTH_USERS_FILE || './auth-users.multi.local.json')
  .replace(/^\uFEFF/, '')
  .replace(/^\u00EF\u00BB\u00BF/, '');
const parsed = JSON.parse(raw);
const allUsers = Array.isArray(parsed) ? parsed : [parsed];

if (allUsers.length < USERS) {
  throw new Error(`Fixture has ${allUsers.length} users but USERS=${USERS}`);
}

const activeUsers = allUsers.slice(0, USERS);

const writeFailure = new Rate('write_failure');
const write5xx = new Rate('write_5xx');
const write402 = new Rate('write_402');
const write429 = new Rate('write_429');
const writeLatency = new Trend('write_latency', true);
const readLatency = new Trend('auth_read_latency', true);
const writes = new Counter('write_operations');

export const options = {
  scenarios: {
    multiuser_write: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '30s', target: Math.max(1, Math.round(USERS * 0.2)) },
        { duration: '30s', target: Math.max(1, Math.round(USERS * 0.5)) },
        { duration: '30s', target: USERS },
        { duration: HOLD, target: USERS },
        { duration: '30s', target: 0 },
      ],
      gracefulRampDown: '30s',
      gracefulStop: '30s',
    },
  },
  thresholds: {
    checks: ['rate>0.99'],
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<1500', 'p(99)<3000'],
    write_failure: ['rate<0.01'],
    write_5xx: ['rate<0.005'],
    write_402: ['rate<0.005'],
    write_429: ['rate<0.005'],
    write_latency: ['p(95)<1000', 'p(99)<2500'],
    auth_read_latency: ['p(95)<1000'],
  },
  userAgent: 'BELTRIP-MultiUser-Write-QA/k6',
};

function fixtureForVu() {
  return activeUsers[(__VU - 1) % activeUsers.length];
}

function params(user, action) {
  return {
    headers: {
      Authorization: `Bearer ${user.accessToken}`,
      'Content-Type': 'application/json',
    },
    timeout: '10s',
    tags: { action },
  };
}

function record(res, action, expectedStatuses) {
  const ok = expectedStatuses.includes(res.status);
  writeLatency.add(res.timings.duration, { action });
  writeFailure.add(!ok, { action, status: String(res.status) });
  write5xx.add(res.status >= 500, { action });
  write402.add(res.status === 402, { action });
  write429.add(res.status === 429, { action });
  writes.add(1, { action });

  check(res, {
    [`${action}: expected status`]: (r) => expectedStatuses.includes(r.status),
  });
  return ok;
}

function authRead(user) {
  const res = http.get(`${BACKEND}/api/profile`, {
    headers: { Authorization: `Bearer ${user.accessToken}` },
    timeout: '10s',
    tags: { action: 'profile-read' },
  });
  readLatency.add(res.timings.duration);
  check(res, { 'profile read 200': (r) => r.status === 200 });
}

function writeChat(user) {
  const res = http.post(
    `${BACKEND}/api/trips/${user.tripId}/messages`,
    JSON.stringify({ text: `QA load ${user.userId.slice(0, 8)} ${Date.now()} ${__ITER}` }),
    params(user, 'chat-create')
  );
  record(res, 'chat-create', [200, 201]);
}

function toggleReaction(user) {
  const emojis = ['👍', '❤️', '🔥', '✅'];
  const emoji = emojis[(user.memberIndex + __ITER) % emojis.length];
  const res = http.patch(
    `${BACKEND}/api/trips/${user.tripId}/messages/${user.seedMessageId}/reactions`,
    JSON.stringify({ emoji }),
    params(user, 'reaction-toggle')
  );
  record(res, 'reaction-toggle', [200]);
}

function votePoll(user) {
  const ids = Array.isArray(user.pollOptionIds) ? user.pollOptionIds : [];
  const optionId = ids[(user.memberIndex + __ITER) % ids.length];
  const res = http.post(
    `${BACKEND}/api/trips/${user.tripId}/polls/${user.seedPollId}/vote`,
    JSON.stringify({ optionId }),
    params(user, 'poll-vote')
  );
  record(res, 'poll-vote', [200]);
}

function taskLifecycle(user) {
  const created = http.post(
    `${BACKEND}/api/trips/${user.tripId}/tasks`,
    JSON.stringify({
      title: `QA temp task ${user.userId.slice(0, 8)} ${Date.now()} ${__ITER}`,
      description: 'Temporary load-test task',
    }),
    params(user, 'task-create')
  );

  if (!record(created, 'task-create', [200, 201])) return;

  let task;
  try {
    task = created.json();
  } catch {
    writeFailure.add(true, { action: 'task-create-json' });
    return;
  }
  if (!task || !task.id) {
    writeFailure.add(true, { action: 'task-create-json' });
    return;
  }

  const patched = http.patch(
    `${BACKEND}/api/trips/${user.tripId}/tasks/${task.id}`,
    JSON.stringify({ completed: true }),
    params(user, 'task-complete')
  );
  record(patched, 'task-complete', [200]);

  const deleted = http.del(
    `${BACKEND}/api/trips/${user.tripId}/tasks/${task.id}`,
    null,
    params(user, 'task-delete')
  );
  record(deleted, 'task-delete', [204]);
}

function toggleSharedTask(user) {
  const res = http.patch(
    `${BACKEND}/api/trips/${user.tripId}/tasks/${user.seedTaskId}`,
    JSON.stringify({ completed: ((__ITER + user.memberIndex) % 2) === 0 }),
    params(user, 'shared-task-toggle')
  );
  record(res, 'shared-task-toggle', [200]);
}

function markRead(user) {
  const res = http.post(
    `${BACKEND}/api/trips/${user.tripId}/messages/read`,
    JSON.stringify({}),
    params(user, 'chat-read-marker')
  );
  record(res, 'chat-read-marker', [204]);
}

export default function () {
  const user = fixtureForVu();
  if (!user || !user.accessToken || !user.tripId) {
    throw new Error('Invalid multi-user fixture');
  }

  if (__ITER % 5 === 0) authRead(user);

  const r = Math.random();
  if (r < 0.25) writeChat(user);
  else if (r < 0.45) toggleReaction(user);
  else if (r < 0.65) votePoll(user);
  else if (r < 0.80) taskLifecycle(user);
  else if (r < 0.90) toggleSharedTask(user);
  else markRead(user);

  sleep(3 + Math.random() * 3);
}

function fmt(metric) {
  if (!metric || !metric.values) return 'n/a';
  const v = metric.values;
  const ms = (x) => typeof x === 'number' ? `${x.toFixed(1)} ms` : 'n/a';
  return `avg=${ms(v.avg)} med=${ms(v.med)} p90=${ms(v['p(90)'])} p95=${ms(v['p(95)'])} p99=${ms(v['p(99)'])} max=${ms(v.max)}`;
}

export function handleSummary(data) {
  const m = data.metrics || {};
  const text = [
    '',
    'BELTRIP multi-user/write QA complete',
    `write_latency:     ${fmt(m.write_latency)}`,
    `auth_read_latency: ${fmt(m.auth_read_latency)}`,
    `http_req_duration: ${fmt(m.http_req_duration)}`,
    `write_failure:     ${m.write_failure?.values?.rate ?? 'n/a'}`,
    `write_5xx:         ${m.write_5xx?.values?.rate ?? 'n/a'}`,
    `write_402:         ${m.write_402?.values?.rate ?? 'n/a'}`,
    `write_429:         ${m.write_429?.values?.rate ?? 'n/a'}`,
    '',
    'Full JSON: qa-multiuser-write-summary.json',
    '',
  ].join('\n');

  return {
    stdout: text,
    'qa-multiuser-write-summary.json': JSON.stringify(data, null, 2),
  };
}
