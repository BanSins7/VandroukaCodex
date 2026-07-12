import { QaReport, assert, assertQaIdentity, request } from "./lib.mjs";

const report = new QaReport("providers");

await report.check("Google OAuth provider is configured", async () => {
  const { response, body } = await request("/api/auth/providers");
  assert(response.status === 200 && body?.google, `Google provider ${response.status}`);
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
