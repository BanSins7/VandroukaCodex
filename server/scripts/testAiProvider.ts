import assert from "node:assert/strict";

const originalEnv = { ...process.env };
const originalFetch = globalThis.fetch;
const originalConsoleInfo = console.info;
const originalConsoleWarn = console.warn;

console.info = () => {};
console.warn = () => {};

async function importProvider(): Promise<typeof import("../src/llmProvider.js")> {
  return import(`../src/llmProvider.js?t=${Date.now()}-${Math.random()}`);
}

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";

function resetEnv() {
  process.env = { ...originalEnv };
  delete process.env.OPENROUTER_API_KEY;
  delete process.env.OPENROUTER_MODEL;
  delete process.env.OPENROUTER_MODEL_CHAT;
  delete process.env.OPENROUTER_MODEL_CLASSIFY;
  delete process.env.OPENROUTER_MODEL_ROUTE;
  delete process.env.OPENROUTER_MODEL_VALIDATE;
  delete process.env.OPENROUTER_BASE_URL;
  delete process.env.APP_ENV;
  delete process.env.AI_PROVIDER_TIMEOUT_MS;
  process.env.GROQ_API_KEY = "ignored-groq-key";
  process.env.GROQ_MODEL = "ignored-groq-model";
}

function okResponse(content: string): Response {
  return Response.json({ choices: [{ message: { content } }] });
}

try {
  resetEnv();
  let provider = await importProvider();
  assert.equal(
    provider.isServerAiConfigured("chat"),
    false,
    "Groq must not configure the server AI provider"
  );

  process.env.OPENROUTER_API_KEY = "openrouter-test";
  provider = await importProvider();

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
    calls.push({
      url: String(url),
      authorization: headers.get("Authorization"),
      body: JSON.parse(String(init?.body ?? "{}")),
    });
    return okResponse("openrouter-ok");
  }) as typeof fetch;

  let response = await provider.createServerChatCompletion({
    task: "chat",
    messages: [{ role: "user", content: "ping" }],
    stream: false,
  });
  assert.equal(response.ok, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.url, OPENROUTER_URL);
  assert.equal(calls[0]?.authorization, "Bearer openrouter-test");
  assert.equal(calls[0]?.body.model, "google/gemini-3.1-flash-lite");
  assert.equal(calls[0]?.body.response_format, undefined, "plain chat must stay textual");
  assert.deepEqual(calls[0]?.body.provider, {
    allow_fallbacks: false,
    require_parameters: true,
    data_collection: "deny",
  });

  process.env.APP_ENV = "qa";
  process.env.OPENROUTER_BASE_URL = "http://127.0.0.1:4200/api/v1";
  provider = await importProvider();
  const qaCalls: string[] = [];
  globalThis.fetch = (async (url) => {
    qaCalls.push(String(url));
    return okResponse("qa-openrouter-ok");
  }) as typeof fetch;
  await provider.createServerChatCompletion({
    task: "chat",
    messages: [{ role: "user", content: "qa" }],
  });
  assert.deepEqual(qaCalls, ["http://127.0.0.1:4200/api/v1/chat/completions"]);

  process.env.APP_ENV = "production";
  provider = await importProvider();
  const productionCalls: string[] = [];
  globalThis.fetch = (async (url) => {
    productionCalls.push(String(url));
    return okResponse("production-openrouter-ok");
  }) as typeof fetch;
  await provider.createServerChatCompletion({
    task: "chat",
    messages: [{ role: "user", content: "production" }],
  });
  assert.deepEqual(productionCalls, [OPENROUTER_URL]);

  delete process.env.APP_ENV;
  delete process.env.OPENROUTER_BASE_URL;
  provider = await importProvider();

  process.env.OPENROUTER_MODEL_ROUTE = "route-model";
  provider = await importProvider();
  const taskBodies: Array<{ model: string }> = [];
  globalThis.fetch = (async (_url, init) => {
    taskBodies.push(JSON.parse(String(init?.body ?? "{}")));
    return okResponse("route-ok");
  }) as typeof fetch;
  await provider.createServerChatCompletion({
    task: "route",
    messages: [{ role: "user", content: "route" }],
    stream: false,
  });
  assert.equal(taskBodies[0]?.model, "route-model");
  assert.deepEqual(
    (taskBodies[0] as { response_format?: { type?: string } })?.response_format,
    { type: "json_object" }
  );

  const manualBodies: Array<{ model: string }> = [];
  globalThis.fetch = (async (_url, init) => {
    manualBodies.push(JSON.parse(String(init?.body ?? "{}")));
    return okResponse("manual-ok");
  }) as typeof fetch;
  await provider.createServerChatCompletion({
    task: "chat",
    model: "manual-model",
    messages: [{ role: "user", content: "manual" }],
    stream: false,
  });
  assert.equal(manualBodies[0]?.model, "manual-model");

  const failureCalls: string[] = [];
  globalThis.fetch = (async (url) => {
    failureCalls.push(String(url));
    return new Response("balance", { status: 402 });
  }) as typeof fetch;
  let thrown: unknown = null;
  try {
    await provider.createServerChatCompletion({
      task: "chat",
      messages: [{ role: "user", content: "ping" }],
      stream: false,
    });
  } catch (error) {
    thrown = error;
  }
  assert.ok(thrown instanceof Error);
  assert.deepEqual(failureCalls, [OPENROUTER_URL], "must not call another AI service");
  assert.ok(!(thrown as Error).message.includes("openrouter-test"), "must not leak key");
  assert.ok(!(thrown as Error).message.includes("ignored-groq-key"), "must not leak ignored keys");

  resetEnv();
  provider = await importProvider();
  await assert.rejects(
    provider.createServerChatCompletion({
      task: "chat",
      messages: [{ role: "user", content: "ping" }],
    }),
    /OPENROUTER_API_KEY/
  );

  resetEnv();
  process.env.OPENROUTER_API_KEY = "openrouter-test";
  const embeddingCalls: Array<{
    url: string;
    body: {
      model?: string;
      provider?: {
        allow_fallbacks?: boolean;
        require_parameters?: boolean;
        data_collection?: string;
      };
    };
  }> = [];
  globalThis.fetch = (async (url, init) => {
    embeddingCalls.push({
      url: String(url),
      body: JSON.parse(String(init?.body ?? "{}")),
    });
    return Response.json({ data: [{ embedding: Array.from({ length: 1536 }, () => 0) }] });
  }) as typeof fetch;
  const embeddings = await import(`../src/rag/embeddings.js?t=${Date.now()}-${Math.random()}`);
  const vector = await embeddings.embedText("Беларусь");
  assert.equal(vector?.length, 1536);
  assert.equal(embeddingCalls[0]?.url, "https://openrouter.ai/api/v1/embeddings");
  assert.deepEqual(embeddingCalls[0]?.body.provider, {
    allow_fallbacks: false,
    require_parameters: true,
    data_collection: "deny",
  });
} finally {
  globalThis.fetch = originalFetch;
  console.info = originalConsoleInfo;
  console.warn = originalConsoleWarn;
  process.env = originalEnv;
}

console.log("OpenRouter-only server AI provider checks passed");
