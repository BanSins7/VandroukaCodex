import { QaReport, assert, assertQaIdentity, baseUrl, request } from "./lib.mjs";

const report = new QaReport("providers");

await report.check("Google OAuth provider is configured", async () => {
  const { response, body } = await request("/api/auth/providers");
  assert(response.status === 200 && body?.google, `Google provider ${response.status}`);
});

await report.check("Google OAuth callback matches current host", async () => {
  const csrfResponse = await fetch(`${baseUrl}/api/auth/csrf`, { redirect: "manual" });
  const csrf = await csrfResponse.json();
  const cookieValues = typeof csrfResponse.headers.getSetCookie === "function"
    ? csrfResponse.headers.getSetCookie()
    : [csrfResponse.headers.get("set-cookie") ?? ""];
  const cookie = cookieValues.map((value) => value.split(";", 1)[0]).filter(Boolean).join("; ");
  const form = new URLSearchParams({ csrfToken: csrf.csrfToken, callbackUrl: `${baseUrl}/auth/callback` });
  const signInResponse = await fetch(`${baseUrl}/api/auth/signin/google`, {
    method: "POST",
    redirect: "manual",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: cookie, "X-Auth-Return-Redirect": "1" },
    body: form,
  });
  const payload = await signInResponse.json().catch(() => ({}));
  const authorizationUrl = payload.url ?? signInResponse.headers.get("location");
  assert(typeof authorizationUrl === "string" && authorizationUrl.includes("accounts.google.com"), `Google authorization URL ${signInResponse.status}`);
  const googleUrl = new URL(authorizationUrl);
  const redirectUri = googleUrl.searchParams.get("redirect_uri");
  assert(redirectUri === `${baseUrl}/api/auth/callback/google`, `Google redirect_uri ${redirectUri}`);
  assert(googleUrl.searchParams.get("prompt") === "select_account", "Google must require explicit account selection");
});

await report.check("Auth.js logout clears Google session cookie", async () => {
  const csrfResponse = await fetch(`${baseUrl}/api/auth/csrf`);
  const csrf = await csrfResponse.json();
  const csrfCookies = typeof csrfResponse.headers.getSetCookie === "function"
    ? csrfResponse.headers.getSetCookie()
    : [csrfResponse.headers.get("set-cookie") ?? ""];
  const cookie = csrfCookies.map((value) => value.split(";", 1)[0]).filter(Boolean).join("; ");
  const secureCookiePrefix = new URL(baseUrl).protocol === "https:" ? "__Secure-" : "";
  const sessionCookieName = `${secureCookiePrefix}authjs.session-token`;
  const response = await fetch(`${baseUrl}/api/auth/signout`, {
    method: "POST",
    redirect: "manual",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Cookie: `${cookie}; ${sessionCookieName}=qa-release-invalid-session`,
      "X-Auth-Return-Redirect": "1",
    },
    body: new URLSearchParams({ csrfToken: csrf.csrfToken, callbackUrl: `${baseUrl}/auth` }),
  });
  const clearedCookies = typeof response.headers.getSetCookie === "function"
    ? response.headers.getSetCookie()
    : [response.headers.get("set-cookie") ?? ""];
  assert(response.status === 200, `Auth.js signout ${response.status}`);
  assert(
    clearedCookies.some((value) => value.includes(`${sessionCookieName}=`) && /Max-Age=0/i.test(value)),
    "Auth.js session cookie was not cleared",
  );
});

await report.check("Yandex station search returns Minsk", async () => {
  const { response, body } = await request("/api/transport/yandex/stations/search?q=Minsk&lang=ru_RU", { timeout: 30_000 });
  assert(response.status === 200 && Array.isArray(body?.stations) && body.stations.length > 0, `Yandex stations ${response.status}`);
});

await report.check("Yandex Moscow to Minsk flights are parameterized", async () => {
  const date = new Date(Date.now() + 31 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const { response, body } = await request(`/api/transport/yandex/route?from=Moscow&to=Minsk&date=${date}&mode=flight&lang=ru_RU`, { timeout: 30_000 });
  assert(response.status === 200 && Array.isArray(body?.options) && body.options.length > 0, `Yandex flight route ${response.status}`);
  assert(body.options.some((option) => /MOW|Moscow|Москва/i.test(JSON.stringify(option)) && /MSQ|Minsk|Минск/i.test(JSON.stringify(option))), "flight options lost endpoints");
});

const email = process.env.QA_TEST_EMAIL;
if (email) {
  assertQaIdentity(email);
  await report.check("email verification delivery accepted", async () => {
    const { response, body } = await request("/api/auth/email-link", { method: "POST", body: JSON.stringify({ email }), timeout: 30_000 });
    assert(response.status === 200 && body?.ok, `email delivery ${response.status}: ${body?.error ?? "unknown"}`);
  }, { optional: process.env.QA_REQUIRE_EMAIL !== "1" });
} else {
  await report.check("email verification delivery accepted", () => {
    throw new Error("Set QA_TEST_EMAIL to a disposable deliverable inbox");
  }, { optional: true });
}

const output = await report.save();
if (output.results.some((item) => item.status === "failed")) process.exitCode = 1;
if (process.env.QA_REQUIRE_EMAIL === "1" && output.results.some((item) => item.status === "skipped")) process.exitCode = 2;
