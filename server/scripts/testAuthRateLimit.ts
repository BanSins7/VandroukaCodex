import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import express from "express";

process.env.SERVICE_TOKEN = "auth-rate-limit-contract-token";
process.env.JWT_SECRET ??= "auth-rate-limit-contract-jwt";

const { authAttemptLimit, AUTH_ATTEMPTS_PER_ACCOUNT, AUTH_ATTEMPTS_PER_IP } = await import("../src/auth/rateLimit.js");
const { optionalAuth } = await import("../src/auth/middleware.js");
const { signAccess } = await import("../src/auth/jwt.js");
const { clientIpBucket } = await import("../src/lib/clientIp.js");
// The real BFF helper, so a change on one side only fails here.
const clientHelper = new URL("../../client/src/lib/backendClientIp.ts", import.meta.url).href;
const { clientIpHeaders } = (await import(clientHelper)) as {
  clientIpHeaders(req: { headers: Headers }): Record<string, string>;
};

const app = express();
app.set("trust proxy", 1);
app.use(express.json());
app.post("/attempt", optionalAuth, authAttemptLimit, (_req, res) => {
  res.status(401).json({ error: "reached handler" });
});
const server = app.listen(0, "127.0.0.1");
await new Promise((resolve) => server.once("listening", resolve));
const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/attempt`;

async function attempt(headers: Record<string, string>, body: unknown): Promise<number> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
  await res.arrayBuffer();
  return res.status;
}

const visitor = (ip: string) => clientIpHeaders({ headers: new Headers({ "x-real-ip": ip }) });

async function repeat(count: number, run: (index: number) => Promise<number>): Promise<number[]> {
  const statuses: number[] = [];
  for (let index = 0; index < count; index += 1) statuses.push(await run(index));
  return statuses;
}

try {
  const many = await repeat(AUTH_ATTEMPTS_PER_ACCOUNT * 3, (i) =>
    attempt(visitor(`10.0.0.${i + 1}`), { email: `visitor${i}@example.com` }));
  assert.ok(many.every((status) => status === 401));
  console.log("PASS different visitors do not share a limit");

  const victim = { email: "victim@example.com" };
  const attacker = visitor("10.1.0.1");
  const own = await repeat(AUTH_ATTEMPTS_PER_ACCOUNT, () => attempt(attacker, victim));
  assert.ok(own.every((status) => status === 401));
  assert.equal(await attempt(attacker, victim), 429);
  assert.equal(await attempt(attacker, { email: "  VICTIM@example.com " }), 429);
  assert.equal(await attempt(attacker, { email: "other@example.com" }), 401);
  assert.equal(await attempt(visitor("10.1.0.2"), victim), 401);
  console.log("PASS account limit is per address and account");

  const walker = visitor("10.2.0.1");
  const walked = await repeat(AUTH_ATTEMPTS_PER_IP, (i) => attempt(walker, { email: `walk${i}@example.com` }));
  assert.ok(walked.every((status) => status === 401));
  assert.equal(await attempt(walker, { email: "walk-last@example.com" }), 429);
  console.log("PASS one address cannot walk through many accounts");

  const signature = visitor("10.3.0.1")["x-beltrip-client-ip-signature"]!;
  const forged = await repeat(AUTH_ATTEMPTS_PER_ACCOUNT + 1, (i) =>
    attempt({ "x-beltrip-client-ip": `10.3.1.${i + 1}`, "x-beltrip-client-ip-signature": signature }, { email: "forged@example.com" }));
  assert.equal(forged.at(-1), 429);
  console.log("PASS unsigned client addresses are ignored");

  const bearer = { Authorization: `Bearer ${signAccess({ sub: "user-1", email: "me@example.com", name: "Me" })}` };
  const signedIn = await repeat(AUTH_ATTEMPTS_PER_ACCOUNT + 1, (i) =>
    attempt({ ...visitor("10.4.0.1"), ...bearer }, { email: `decoy${i}@example.com` }));
  assert.equal(signedIn.at(-1), 429);
  console.log("PASS signed-in user cannot reset the limit with another email");

  assert.equal(clientIpBucket("2001:db8:1:2:aaaa::1"), clientIpBucket("2001:db8:1:2::ffff"));
  assert.notEqual(clientIpBucket("2001:db8:1:2::1"), clientIpBucket("2001:db8:1:3::1"));
  assert.equal(clientIpBucket("::1"), "0:0:0:0::/64");
  assert.equal(clientIpBucket("203.0.113.7"), "203.0.113.7");
  console.log("PASS IPv6 addresses are grouped by /64");

  const spoofed = clientIpHeaders({ headers: new Headers({ "x-forwarded-for": "1.1.1.1, 203.0.113.7" }) });
  assert.equal(spoofed["x-beltrip-client-ip"], "203.0.113.7");
  assert.deepEqual(clientIpHeaders({ headers: new Headers({ "x-real-ip": "not-an-ip" }) }), {});
  console.log("PASS visitor address comes from the trusted proxy entry");
} finally {
  server.closeAllConnections();
  server.close();
}
