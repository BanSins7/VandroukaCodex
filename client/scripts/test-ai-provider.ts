import assert from "node:assert/strict";

const originalEnv = { ...process.env };
const originalFetch = globalThis.fetch;

delete process.env.OPENROUTER_API_KEY;
delete process.env.OPENROUTER_BASE_URL;
delete process.env.APP_ENV;
process.env.GROQ_API_KEY = "ignored-groq-key";
process.env.GROQ_MODEL = "ignored-groq-model";

let provider = await import(`../src/lib/aiProvider.ts?empty=${Date.now()}`);
assert.equal(provider.isAiConfigured(), false, "Groq must not configure the AI provider");
assert.equal(provider.getAiConfig(), null);

process.env.OPENROUTER_API_KEY = "openrouter-test";
process.env.OPENROUTER_MODEL = "google/gemini-3.1-flash-lite";

provider = await import(`../src/lib/aiProvider.ts?configured=${Date.now()}`);
const config = provider.getAiConfig("chat");
assert.equal(config?.provider, "openrouter");
assert.equal(config?.model, "google/gemini-3.1-flash-lite");
assert.equal(config?.url, "https://openrouter.ai/api/v1/chat/completions");

process.env.APP_ENV = "qa";
process.env.OPENROUTER_BASE_URL = "http://127.0.0.1:4200/api/v1";
provider = await import(`../src/lib/aiProvider.ts?qa=${Date.now()}`);
assert.equal(provider.getAiConfig("chat")?.url, "http://127.0.0.1:4200/api/v1/chat/completions");

process.env.APP_ENV = "production";
process.env.OPENROUTER_BASE_URL = "http://127.0.0.1:4200/api/v1";
provider = await import(`../src/lib/aiProvider.ts?production=${Date.now()}`);
assert.equal(provider.getAiConfig("chat")?.url, "https://openrouter.ai/api/v1/chat/completions");

const calls: Array<{
  url: string;
  authorization: string | null;
  body: {
    model: string;
    response_format?: { type?: string };
    provider?: {
      allow_fallbacks?: boolean;
      require_parameters?: boolean;
      data_collection?: string;
    };
  };
}> = [];

globalThis.fetch = (async (url, init) => {
  const headers = new Headers(init?.headers);
  const body = JSON.parse(String(init?.body ?? "{}"));
  calls.push({
    url: String(url),
    authorization: headers.get("Authorization"),
    body,
  });
  return Response.json({ choices: [{ message: { content: "ok" } }] });
}) as typeof fetch;

try {
  const response = await provider.createChatCompletion({
    task: "chat",
    messages: [{ role: "user", content: "ping" }],
    stream: false,
  });

  assert.equal(response.ok, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.url, "https://openrouter.ai/api/v1/chat/completions");
  assert.equal(calls[0]?.authorization, "Bearer openrouter-test");
  assert.equal(calls[0]?.body.model, "google/gemini-3.1-flash-lite");
  assert.equal(calls[0]?.body.response_format, undefined, "plain chat must stay textual");
  assert.deepEqual(calls[0]?.body.provider, {
    allow_fallbacks: false,
    require_parameters: true,
    data_collection: "deny",
  });

  await provider.createChatCompletion({
    task: "classify",
    messages: [{ role: "user", content: "classify" }],
    stream: false,
  });
  assert.deepEqual(calls[1]?.body.response_format, { type: "json_object" });
} finally {
  globalThis.fetch = originalFetch;
  process.env = originalEnv;
}

console.log("OpenRouter-only client AI provider checks passed");
