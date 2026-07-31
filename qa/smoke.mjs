import fs from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import { loadRuntimeEnv, logDir, repoRoot, seedManifestFile } from "./env/runtime.mjs";
import { QaReport, apiUrl, assert, sanitizeArtifactValue } from "./lib.mjs";

const runtime = loadRuntimeEnv(true);
const requireFromServer = createRequire(path.join(repoRoot, "server", "package.json"));
const { Pool } = requireFromServer("pg");
const WebSocket = requireFromServer("ws");
const report = new QaReport("smoke");

async function jsonFetch(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { "content-type": "application/json", ...(options.headers || {}) },
    signal: AbortSignal.timeout(options.timeout || 15_000),
  });
  const body = await response.json().catch(() => null);
  return { response, body };
}

async function login(email, password) {
  const { response, body } = await jsonFetch(`${apiUrl}/api/auth/login`, {
    method: "POST", body: JSON.stringify({ email, password }),
  });
  assert(response.status === 200 && body?.accessToken, `login failed for QA alias (${response.status})`);
  return body;
}

function waitForSocketOpen(socket, label) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} WebSocket open timeout`)), 8_000);
    socket.once("open", () => { clearTimeout(timer); resolve(); });
    socket.once("error", (error) => { clearTimeout(timer); reject(error); });
  });
}

function waitForMessage(socket, predicate) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("WebSocket condition timeout")), 8_000);
    const onMessage = (raw) => {
      try {
        const message = JSON.parse(raw.toString());
        if (!predicate(message)) return;
        clearTimeout(timer); socket.off("message", onMessage); resolve(message);
      } catch { /* wait for a matching JSON message */ }
    };
    socket.on("message", onMessage);
  });
}

await report.check("service health and local routing", async () => {
  const targets = [
    [`${runtime.QA_FAKE_URL}/health`, 200], [`${runtime.QA_API_URL}/api/health`, 200],
    [`${runtime.QA_BASE_URL}/ru/auth`, 200], [`${runtime.QA_LANDING_URL}/ru`, 200],
  ];
  const statuses = [];
  for (const [url, expected] of targets) {
    const response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(15_000) });
    assert(response.status === expected, `${new URL(url).pathname} returned ${response.status}`);
    statuses.push(response.status);
  }
  return { statuses };
});

await report.check("fixture manifest and idempotent aliases", async () => {
  const manifest = JSON.parse(await fs.readFile(seedManifestFile, "utf8"));
  const pool = new Pool({ connectionString: runtime.QA_DATABASE_URL, max: 1 });
  try {
    const aliases = await pool.query("SELECT count(*)::int AS total,count(DISTINCT alias)::int AS distinct_total FROM qa_fixture_aliases");
    const foreignTourist = await pool.query(
      `SELECT count(*)::int AS count FROM route_stops WHERE source='qa-recorded' AND stop_type='attraction' AND NOT (lat BETWEEN 51 AND 56 AND lng BETWEEN 23 AND 33)`
    );
    assert(aliases.rows[0].total === aliases.rows[0].distinct_total, "duplicate fixture aliases found");
    assert(aliases.rows[0].total === manifest.aliases.length, "seed manifest alias count drift");
    assert(foreignTourist.rows[0].count === 0, "foreign tourist POI fixture found");
    return { aliases: aliases.rows[0].total, deferred: manifest.deferred.map((item) => item.alias) };
  } finally { await pool.end(); }
});

await report.check("recorded email, push, OpenRouter and geocoding fakes", async () => {
  await jsonFetch(`${runtime.QA_FAKE_URL}/reset`, { method: "POST", body: "{}" });
  const unverified = await jsonFetch(`${apiUrl}/api/auth/login`, {
    method: "POST",
    body: JSON.stringify({ email: runtime.QA_UNVERIFIED_EMAIL, password: runtime.QA_UNVERIFIED_PASSWORD }),
  });
  assert(unverified.response.status === 403 && unverified.body?.verificationRequired, "unverified login did not use email flow");
  const push = await jsonFetch(`${runtime.QA_FAKE_URL}/push`, {
    method: "POST", body: JSON.stringify({ alias: "notification-24h", messageKey: "trip.reminder.24h" }),
  });
  assert(push.response.status === 202, "push fake rejected request");
  const openrouter = await jsonFetch(`${runtime.QA_FAKE_URL}/api/v1/chat/completions`, {
    method: "POST",
    body: JSON.stringify({ model: "google/gemini-3.1-flash-lite", provider: { allow_fallbacks: false }, messages: [{ role: "user", content: "qa" }] }),
  });
  assert(openrouter.response.status === 200 && openrouter.body?.choices?.[0]?.message?.content, "OpenRouter fake response invalid");
  const geocode = await jsonFetch(`${apiUrl}/api/geocode?q=Minsk`);
  const lat = Number(geocode.body?.hit?.lat);
  const lng = Number(geocode.body?.hit?.lon);
  assert(geocode.response.status === 200 && geocode.body?.ok && lat >= 51 && lat <= 56 && lng >= 23 && lng <= 33, "geocoder fake returned an invalid Belarus point");
  const events = await jsonFetch(`${runtime.QA_FAKE_URL}/events`);
  assert(events.body.mail.some((item) => item.recipient === runtime.QA_UNVERIFIED_EMAIL && item.hasLocalLink), "sanitized email event missing");
  assert(events.body.push.some((item) => item.alias === "notification-24h"), "push event missing");
  assert(events.body.openrouter.some((item) => item.model === "google/gemini-3.1-flash-lite"), "OpenRouter contract event missing");
  assert(events.body.geocode.some((item) => item.kind === "search"), "geocode event missing");
  return { mail: events.body.mail.length, push: events.body.push.length, openrouter: events.body.openrouter.length, geocode: events.body.geocode.length };
});

await report.check("two authenticated WebSocket clients synchronize", async () => {
  const organizer = await login(runtime.QA_ORGANIZER_EMAIL, runtime.QA_ORGANIZER_PASSWORD);
  const member = await login(runtime.QA_MEMBER_EMAIL, runtime.QA_MEMBER_PASSWORD);
  const tripId = "20000000-0000-4000-8000-000000000002";
  const organizerSocket = new WebSocket(`${runtime.QA_WS_URL}?token=${encodeURIComponent(organizer.accessToken)}&tripId=${tripId}`);
  const memberSocket = new WebSocket(`${runtime.QA_WS_URL}?token=${encodeURIComponent(member.accessToken)}&tripId=${tripId}`);
  try {
    await Promise.all([waitForSocketOpen(organizerSocket, "organizer"), waitForSocketOpen(memberSocket, "member")]);
    const received = waitForMessage(memberSocket, (message) => message.type === "typing" && message.userId === organizer.user.id);
    organizerSocket.send(JSON.stringify({ type: "typing" }));
    const event = await received;
    return { eventType: event.type, senderAlias: "organizer-a", receiverAlias: "member" };
  } finally {
    organizerSocket.close(); memberSocket.close();
  }
});

const output = await report.save();
await fs.copyFile(seedManifestFile, path.join(output.artifactDir, "seed-manifest.json"));
await fs.mkdir(path.join(output.artifactDir, "logs"), { recursive: true });
for (const name of ["fake", "api", "client", "landing"]) {
  const source = path.join(logDir, `${name}.log`);
  try {
    const log = sanitizeArtifactValue(await fs.readFile(source, "utf8"));
    await fs.writeFile(path.join(output.artifactDir, "logs", `${name}.log`), log.slice(-100_000), "utf8");
  } catch { /* log may not exist if the service was externally managed */ }
}
if (output.results.some((item) => item.status === "failed")) process.exitCode = 1;
