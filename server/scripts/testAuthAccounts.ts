/**
 * Registration, sign-in and e-mail confirmation against a real database.
 * Needs DATABASE_URL of a migrated, disposable database.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";
import nodemailer from "nodemailer";

process.env.JWT_SECRET ??= "auth-accounts-test-secret-0123456789abcdef";
process.env.SERVICE_TOKEN ??= "auth-accounts-test-token-0123456789abcdef";
process.env.PUBLIC_APP_URL = "https://app.example.test";
process.env.SMTP_HOST = "smtp.example.test";
process.env.SMTP_AUTH_REQUIRED = "false";
process.env.EMAIL_FROM = "qa@example.test";
process.env.EMAIL_VERIFICATION_REQUIRED = "true";
process.env.EMAIL_VERIFICATION_TEMPORARY_BYPASS = "false";
process.env.APP_ENV = "qa";
process.env.QA_AUTH_ATTEMPTS = "10000";

type Mail = { to: string; text: string };
const mails: Mail[] = [];
Object.assign(nodemailer, {
  createTransport: () => ({ sendMail: async (mail: Mail) => void mails.push(mail), verify: async () => true }),
});

const { createApp } = await import("../src/app.js");
const { MAX_CODE_FAILURES } = await import("../src/auth/emailVerification.js");
const { pool, query, queryOne } = await import("../src/db.js");

const server = http.createServer(createApp(["http://localhost:3000"]));
await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
const run = randomUUID().slice(0, 8);
const address = (name: string) => `${name}-${run}@example.test`;

type Reply = { status: number; body: Record<string, any> };
async function call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Reply> {
  const response = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: (await response.json().catch(() => ({}))) as Record<string, any> };
}
const post = (path: string, body: unknown, headers?: Record<string, string>) => call("POST", path, body, headers);
const register = (email: string, password: string) => post("/auth/register", { email, password, name: password });
const login = (email: string, password: string) => post("/auth/login", { email, password });
const lastMail = (email: string) => {
  const mail = mails.filter((item) => item.to === email).at(-1);
  assert.ok(mail, `no message for ${email}`);
  return {
    code: /\b(\d{6})\b/.exec(mail.text)![1]!,
    token: /token=([0-9a-f]{64})/.exec(mail.text)![1]!,
  };
};
const wrongCode = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, "0");

let passed = 0;
async function check(name: string, body: () => Promise<void>) {
  await body();
  passed += 1;
  console.log(`PASS ${name}`);
}

try {
  await check("registration, confirmation by code and sign-in", async () => {
    const email = address("plain");
    const created = await register(email, "password-1");
    assert.equal(created.status, 201);
    assert.equal((await login(email, "password-1")).status, 403);
    const verified = await post("/auth/verify-email", { email, code: lastMail(email).code, registrationId: created.body.registrationId });
    assert.equal(verified.status, 200);
    assert.ok(verified.body.accessToken && verified.body.refreshToken);
    assert.equal((await login(email, "password-1")).status, 200);
    assert.equal((await register(email, "password-2")).body.code, "EMAIL_ALREADY_REGISTERED");
    assert.equal((await login(email, "password-1")).status, 200);
  });

  await check("a repeated registration does not change the account before confirmation", async () => {
    const email = address("repeat");
    await register(email, "first-password");
    const before = await queryOne("SELECT password_hash, name FROM users WHERE email = $1", [email]);
    assert.equal((await register(email, "second-password")).status, 202);
    assert.deepEqual(await queryOne("SELECT password_hash, name FROM users WHERE email = $1", [email]), before);
    assert.equal((await login(email, "first-password")).status, 403);
    assert.equal((await login(email, "second-password")).status, 403);
    assert.equal((await login(email, "third-password")).status, 401);
  });

  await check("the browser that registered gets its own password, whichever code is typed", async () => {
    const email = address("owner");
    await register(email, "stranger-password");
    const strangerCode = lastMail(email).code;
    const own = await register(email, "owner-password");
    const verified = await post("/auth/verify-email", { email, code: strangerCode, registrationId: own.body.registrationId });
    assert.equal(verified.status, 200, "an earlier code stays valid");
    assert.equal((await login(email, "owner-password")).status, 200);
    assert.equal((await login(email, "stranger-password")).status, 401);
  });

  await check("signing in with the newer password before confirming keeps that password", async () => {
    const email = address("signin");
    await register(email, "older-password");
    await register(email, "newer-password");
    const pending = await login(email, "newer-password");
    assert.equal(pending.status, 403);
    await post("/auth/verification-code", { email });
    assert.equal((await post("/auth/verify-email", { email, code: lastMail(email).code, registrationId: pending.body.registrationId })).status, 200);
    assert.equal((await login(email, "newer-password")).status, 200);
  });

  await check("e-mail links: overlap works, replay and expiry fail", async () => {
    const email = address("link");
    await register(email, "link-password-1");
    await register(email, "link-password-2");
    const older = lastMail(email).token;
    await post("/auth/verification-code", { email });
    assert.equal((await call("GET", `/auth/verify-email?token=${older}`)).status, 200);
    assert.equal((await login(email, "link-password-2")).status, 200);
    assert.equal((await call("GET", `/auth/verify-email?token=${older}`)).status, 400);

    const late = address("late");
    await register(late, "late-password");
    const { code, token } = lastMail(late);
    await query("UPDATE email_verification_challenges SET expires_at = now() - interval '1 minute' WHERE token = $1", [token]);
    await query("UPDATE users SET email_verification_expires = now() - interval '1 minute' WHERE email = $1", [late]);
    const expired = await post("/auth/verify-email", { email: late, code });
    assert.equal(expired.status, 400);
    assert.match(expired.body.error, /истёк/);
    assert.equal((await call("GET", `/auth/verify-email?token=${token}`)).status, 400);
  });

  await check("sign-in and code endpoints do not tell whether an account exists", async () => {
    const known = address("known");
    await register(known, "known-password");
    const unknown = address("unknown");
    const wrongPassword = await login(known, "wrong-password");
    assert.equal(wrongPassword.status, 401);
    assert.deepEqual(wrongPassword, await login(unknown, "wrong-password"));
    const { code } = lastMail(known);
    assert.deepEqual(
      await post("/auth/verify-email", { email: known, code: wrongCode(code) }),
      await post("/auth/verify-email", { email: unknown, code: wrongCode(code) })
    );
    assert.equal((await post("/auth/verification-code", { email: unknown })).status, 200);
  });

  await check("wrong codes are limited per account from any address, the link still works", async () => {
    const email = address("guess");
    await register(email, "guess-password");
    const { code, token } = lastMail(email);
    const guesses = await Promise.all(
      Array.from({ length: MAX_CODE_FAILURES * 3 }, (_, index) =>
        post("/auth/verify-email", { email, code: wrongCode(code) }, { "x-forwarded-for": `10.9.${index}.1` }))
    );
    assert.equal(guesses.filter((reply) => reply.status === 400).length, MAX_CODE_FAILURES);
    assert.equal(guesses.filter((reply) => reply.body.code === "VERIFICATION_ATTEMPTS_EXCEEDED").length, MAX_CODE_FAILURES * 2);
    await post("/auth/verification-code", { email });
    assert.equal((await post("/auth/verify-email", { email, code: lastMail(email).code })).status, 429, "a new code does not reset the counter");
    assert.equal((await call("GET", `/auth/verify-email?token=${token}`)).status, 200);
    assert.equal((await login(email, "guess-password")).status, 200);
  });

  await check("friend request letters use the configured address", async () => {
    const tokens: Record<string, string> = {};
    for (const name of ["inviter", "invitee"]) {
      const email = address(name);
      await register(email, `${name}-password`);
      tokens[name] = (await post("/auth/verify-email", { email, code: lastMail(email).code })).body.accessToken;
    }
    const reply = await post(
      "/friends/requests",
      { email: address("invitee") },
      { authorization: `Bearer ${tokens.inviter}`, origin: "https://evil.example.test" }
    );
    assert.ok(reply.status < 300, JSON.stringify(reply));
    const letter = mails.filter((item) => item.to === address("invitee")).at(-1)!;
    assert.ok(letter.text.includes("https://app.example.test/"), letter.text);
    assert.ok(!JSON.stringify(letter).includes("evil.example.test"));
  });

  console.log(`Account contract: ${passed} passed`);
} finally {
  await query("DELETE FROM users WHERE email LIKE $1", [`%-${run}@example.test`]);
  server.close();
  server.closeAllConnections();
  await pool.end();
}
