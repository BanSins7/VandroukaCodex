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
const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";

function resetEnv() {
  process.env = { ...originalEnv };
  delete process.env.OPENROUTER_API_KEY;
  delete process.env.OPENROUTER_MODEL;
  delete process.env.OPENROUTER_MODEL_CHAT;
  delete process.env.OPENROUTER_MODEL_CLASSIFY;
  delete process.env.OPENROUTER_MODEL_ROUTE;
  delete process.env.OPENROUTER_MODEL_VALIDATE;
  delete process.env.GROQ_API_KEY;
  delete process.env.GROQ_MODEL;
  delete process.env.AI_PROVIDER_TIMEOUT_MS;
}

function configureProviders() {
  process.env.OPENROUTER_API_KEY = "openrouter-test";
  process.env.OPENROUTER_MODEL = "openrouter-model";
  process.env.OPENROUTER_MODEL_CHAT = "openrouter-chat-model";
  process.env.GROQ_API_KEY = "groq-test";
  process.env.GROQ_MODEL = "groq-model";
}

function okResponse(content: string): Response {
  return Response.json({ choices: [{ message: { content } }] });
}

function badResponse(status: number, message: string): Response {
  return new Response(message, { status });
}

try {
  resetEnv();
  let provider = await importProvider();
  assert.equal(provider.isServerAiConfigured("chat"), false);

  resetEnv();
  process.env.OPENROUTER_API_KEY = "openrouter-test";
  process.env.OPENROUTER_MODEL = "openrouter-model";
  provider = await importProvider();
  const singleCalls: string[] = [];
  globalThis.fetch = ((url: string | URL | Request) => {
    singleCalls.push(String(url));
    return Promise.resolve(okResponse("openrouter-ok"));
  }) as typeof fetch;
  let response = await provider.createServerChatCompletion({
    task: "chat",
    messages: [{ role: "user", content: "ping" }],
    stream: false,
  });
  assert.equal(response.ok, true);
  assert.deepEqual(singleCalls, [OPENROUTER_URL]);
  assert.deepEqual(singleCalls, [OPENROUTER_URL]);

  resetEnv();
  configureProviders();
  provider = await importProvider();

  const tracked: string[] = [];
  globalThis.fetch = ((url: string | URL | Request) => {
    tracked.push(String(url));
    return Promise.resolve(okResponse("openrouter-ok"));
  }) as typeof fetch;

  response = await provider.createServerChatCompletion({
    task: "chat",
    messages: [{ role: "user", content: "ping" }],
    stream: false,
  });
  assert.equal(response.ok, true);
  assert.deepEqual(tracked, [OPENROUTER_URL]);

  const fallbackCases: Array<{ name: string; respond: () => Response }> = [
    { name: "402", respond: () => badResponse(402, "balance") },
    { name: "429", respond: () => badResponse(429, "rate") },
    { name: "500", respond: () => badResponse(500, "boom") },
  ];
  for (const cause of fallbackCases) {
    const calls: string[] = [];
    globalThis.fetch = ((url: string | URL | Request) => {
      calls.push(String(url));
      if (String(url) === OPENROUTER_URL) return Promise.resolve(cause.respond());
      return Promise.resolve(okResponse("groq-ok"));
    }) as typeof fetch;
    response = await provider.createServerChatCompletion({
      task: "chat",
      messages: [{ role: "user", content: "ping" }],
      stream: false,
    });
    assert.equal(response.ok, true, `${cause.name} should fall back`);
    assert.deepEqual(calls, [OPENROUTER_URL, GROQ_URL], `${cause.name} call order`);
  }

  const networkCalls: string[] = [];
  globalThis.fetch = ((url: string | URL | Request) => {
    networkCalls.push(String(url));
    if (String(url) === OPENROUTER_URL) return Promise.reject(new Error("network down"));
    return Promise.resolve(okResponse("groq-ok"));
  }) as typeof fetch;
  response = await provider.createServerChatCompletion({
    task: "chat",
    messages: [{ role: "user", content: "ping" }],
    stream: false,
  });
  assert.equal(response.ok, true);
  assert.equal(networkCalls.length, 2);

  const invalidJsonCalls: string[] = [];
  globalThis.fetch = ((url: string | URL | Request) => {
    invalidJsonCalls.push(String(url));
    if (String(url) === OPENROUTER_URL) return Promise.resolve(new Response("not-json", { status: 200 }));
    return Promise.resolve(okResponse("groq-ok"));
  }) as typeof fetch;
  response = await provider.createServerChatCompletion({
    task: "chat",
    messages: [{ role: "user", content: "ping" }],
    stream: false,
  });
  assert.equal(response.ok, true);
  assert.equal(invalidJsonCalls.length, 2);

  const invalidStructCalls: string[] = [];
  globalThis.fetch = ((url: string | URL | Request) => {
    invalidStructCalls.push(String(url));
    if (String(url) === OPENROUTER_URL) return Promise.resolve(Response.json({ wrong: true }));
    return Promise.resolve(okResponse("groq-ok"));
  }) as typeof fetch;
  response = await provider.createServerChatCompletion({
    task: "chat",
    messages: [{ role: "user", content: "ping" }],
    stream: false,
  });
  assert.equal(response.ok, true);
  assert.equal(invalidStructCalls.length, 2);

  const emptyContentCalls: string[] = [];
  globalThis.fetch = ((url: string | URL | Request) => {
    emptyContentCalls.push(String(url));
    if (String(url) === OPENROUTER_URL) return Promise.resolve(Response.json({ choices: [{ message: { content: "   " } }] }));
    return Promise.resolve(okResponse("groq-ok"));
  }) as typeof fetch;
  response = await provider.createServerChatCompletion({
    task: "chat",
    messages: [{ role: "user", content: "ping" }],
    stream: false,
  });
  assert.equal(response.ok, true);
  assert.equal(emptyContentCalls.length, 2);

  const timeoutCalls: string[] = [];
  globalThis.fetch = ((url: string | URL | Request, init?: RequestInit) => {
    timeoutCalls.push(String(url));
    if (String(url) === OPENROUTER_URL) {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new Error("timeout abort")), { once: true });
      });
    }
    return Promise.resolve(okResponse("groq-ok"));
  }) as typeof fetch;
  response = await provider.createServerChatCompletion({
    task: "chat",
    messages: [{ role: "user", content: "ping" }],
    stream: false,
    timeoutMs: 1,
  });
  assert.equal(response.ok, true);
  assert.equal(timeoutCalls.length, 2);

  resetEnv();
  process.env.OPENROUTER_API_KEY = "openrouter-test";
  process.env.OPENROUTER_MODEL = "openrouter-model";
  provider = await importProvider();
  const onlyOpenCalls: string[] = [];
  globalThis.fetch = ((url: string | URL | Request) => {
    onlyOpenCalls.push(String(url));
    return Promise.resolve(okResponse("openrouter-ok"));
  }) as typeof fetch;
  response = await provider.createServerChatCompletion({
    task: "chat",
    messages: [{ role: "user", content: "ping" }],
    stream: false,
  });
  assert.equal(response.ok, true);
  assert.deepEqual(onlyOpenCalls, [OPENROUTER_URL]);

  resetEnv();
  process.env.GROQ_API_KEY = "groq-test";
  process.env.GROQ_MODEL = "groq-model";
  provider = await importProvider();
  const onlyGroqCalls: string[] = [];
  globalThis.fetch = ((url: string | URL | Request) => {
    onlyGroqCalls.push(String(url));
    return Promise.resolve(okResponse("groq-ok"));
  }) as typeof fetch;
  response = await provider.createServerChatCompletion({
    task: "chat",
    messages: [{ role: "user", content: "ping" }],
    stream: false,
  });
  assert.equal(response.ok, true);
  assert.deepEqual(onlyGroqCalls, [GROQ_URL]);

  resetEnv();
  configureProviders();
  provider = await importProvider();
  const bothFailCalls: string[] = [];
  globalThis.fetch = ((url: string | URL | Request) => {
    bothFailCalls.push(String(url));
    if (String(url) === OPENROUTER_URL) return Promise.resolve(badResponse(500, "openrouter boom"));
    return Promise.resolve(Response.json({ bogus: true }));
  }) as typeof fetch;
  let thrown: unknown = null;
  try {
    await provider.createServerChatCompletion({
      task: "chat",
      messages: [{ role: "user", content: "ping" }],
      stream: false,
    });
  } catch (err) {
    thrown = err;
  }
  assert.ok(thrown instanceof Error, "both-fail should throw");
  assert.equal(bothFailCalls.length, 2);
  const message = (thrown as Error).message;
  assert.ok(!message.includes("groq-test"), "must not leak key");
  assert.ok(!message.includes("openrouter-test"), "must not leak key");

  resetEnv();
  configureProviders();
  provider = await importProvider();
  const modelCalls: { url: string; body: string }[] = [];
  globalThis.fetch = ((url: string | URL | Request, init?: RequestInit) => {
    modelCalls.push({ url: String(url), body: String(init?.body ?? "") });
    return Promise.resolve(okResponse("ok"));
  }) as typeof fetch;
  await provider.createServerChatCompletion({
    task: "chat",
    messages: [{ role: "user", content: "ping" }],
    stream: false,
    model: "manual-model",
  });
  assert.equal(modelCalls.length, 1);
  const used = JSON.parse(modelCalls[0].body) as { model: string };
  assert.equal(used.model, "manual-model");

  resetEnv();
  configureProviders();
  provider = await importProvider();
  const fallbackModelCalls: { url: string; body: string }[] = [];
  globalThis.fetch = ((url: string | URL | Request, init?: RequestInit) => {
    fallbackModelCalls.push({ url: String(url), body: String(init?.body ?? "") });
    if (String(url) === OPENROUTER_URL) return Promise.resolve(badResponse(500, "boom"));
    return Promise.resolve(okResponse("groq-ok"));
  }) as typeof fetch;
  await provider.createServerChatCompletion({
    task: "chat",
    messages: [{ role: "user", content: "ping" }],
    stream: false,
    model: "manual-openrouter-model",
  });
  assert.equal(fallbackModelCalls.length, 2);
  const orBody = JSON.parse(fallbackModelCalls[0].body) as { model: string };
  const groqBody = JSON.parse(fallbackModelCalls[1].body) as { model: string };
  assert.equal(orBody.model, "manual-openrouter-model");
  assert.equal(groqBody.model, "groq-model", "groq must always use GROQ_MODEL, not caller override");
} finally {
  globalThis.fetch = originalFetch;
  console.info = originalConsoleInfo;
  console.warn = originalConsoleWarn;
  process.env = originalEnv;
}

console.log("Server AI provider fallback checks passed");
