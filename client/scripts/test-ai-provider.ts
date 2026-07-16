import assert from "node:assert/strict";

const originalEnv = { ...process.env };
const originalFetch = globalThis.fetch;
const originalConsoleInfo = console.info;
const originalConsoleWarn = console.warn;

console.info = () => {};
console.warn = () => {};

async function importProvider(caseName: string) {
  return import(`../src/lib/aiProvider.ts?case=${caseName}-${Date.now()}-${Math.random()}`);
}

function configureProviders() {
  process.env.OPENROUTER_API_KEY = "openrouter-test";
  process.env.OPENROUTER_MODEL = "openrouter-model";
  process.env.OPENROUTER_MODEL_CHAT = "openrouter-chat-model";
  process.env.GROQ_API_KEY = "groq-test";
  process.env.GROQ_MODEL = "groq-model";
}

try {
  delete process.env.OPENROUTER_API_KEY;
  delete process.env.OPENROUTER_MODEL;
  delete process.env.OPENROUTER_MODEL_CHAT;
  delete process.env.GROQ_API_KEY;
  delete process.env.GROQ_MODEL;

  let provider = await importProvider("empty");
  assert.equal(provider.isAiConfigured(), false);
  assert.equal(provider.getAiConfigs().length, 0);

  process.env.OPENROUTER_API_KEY = "openrouter-test";
  assert.deepEqual(provider.getAiConfigs("chat", "manual-model").map((config: { provider: string }) => config.provider), ["openrouter"]);

  configureProviders();
  provider = await importProvider("configured");

  const configs = provider.getAiConfigs("chat");
  assert.deepEqual(configs.map((config: { provider: string }) => config.provider), ["openrouter", "groq"]);
  assert.equal(configs[0].model, "openrouter-chat-model");
  assert.equal(configs[1].model, "groq-model");

  const successCalls: string[] = [];
  globalThis.fetch = (async (url) => {
    successCalls.push(String(url));
    return Response.json({ choices: [{ message: { content: "openrouter-ok" } }] });
  }) as typeof fetch;

  let response = await provider.createChatCompletion({
    task: "chat",
    messages: [{ role: "user", content: "ping" }],
    stream: false,
  });
  assert.equal(response.ok, true);
  assert.deepEqual(successCalls, ["https://openrouter.ai/api/v1/chat/completions"]);

  const fallbackCalls: string[] = [];
  globalThis.fetch = (async (url) => {
    fallbackCalls.push(String(url));
    if (fallbackCalls.length === 1) return new Response("balance exhausted", { status: 402 });
    return Response.json({ choices: [{ message: { content: "groq-ok" } }] });
  }) as typeof fetch;

  response = await provider.createChatCompletion({
    task: "chat",
    messages: [{ role: "user", content: "ping" }],
    stream: false,
  });
  assert.equal(response.ok, true);
  assert.deepEqual(fallbackCalls, [
    "https://openrouter.ai/api/v1/chat/completions",
    "https://api.groq.com/openai/v1/chat/completions",
  ]);

  const invalidCalls: string[] = [];
  globalThis.fetch = (async (url) => {
    invalidCalls.push(String(url));
    if (invalidCalls.length === 1) return Response.json({ wrong: true });
    return Response.json({ choices: [{ message: { content: "groq-ok" } }] });
  }) as typeof fetch;

  response = await provider.createChatCompletion({
    task: "chat",
    messages: [{ role: "user", content: "ping" }],
    stream: false,
  });
  assert.equal(response.ok, true);
  assert.equal(invalidCalls.length, 2);

  const networkCalls: string[] = [];
  globalThis.fetch = (async (url) => {
    networkCalls.push(String(url));
    if (networkCalls.length === 1) throw new Error("network down");
    return Response.json({ choices: [{ message: { content: "groq-ok" } }] });
  }) as typeof fetch;

  response = await provider.createChatCompletion({
    task: "chat",
    messages: [{ role: "user", content: "ping" }],
    stream: false,
  });
  assert.equal(response.ok, true);
  assert.equal(networkCalls.length, 2);

  const serverErrorCalls: string[] = [];
  globalThis.fetch = (async (url) => {
    serverErrorCalls.push(String(url));
    if (serverErrorCalls.length === 1) return new Response("boom", { status: 500 });
    return Response.json({ choices: [{ message: { content: "groq-ok" } }] });
  }) as typeof fetch;

  response = await provider.createChatCompletion({
    task: "chat",
    messages: [{ role: "user", content: "ping" }],
    stream: false,
  });
  assert.equal(response.ok, true);
  assert.equal(serverErrorCalls.length, 2);

  const invalidJsonCalls: string[] = [];
  globalThis.fetch = (async (url) => {
    invalidJsonCalls.push(String(url));
    if (invalidJsonCalls.length === 1) return new Response("not-json", { status: 200 });
    return Response.json({ choices: [{ message: { content: "groq-ok" } }] });
  }) as typeof fetch;

  response = await provider.createChatCompletion({
    task: "chat",
    messages: [{ role: "user", content: "ping" }],
    stream: false,
  });
  assert.equal(response.ok, true);
  assert.equal(invalidJsonCalls.length, 2);

  const emptyContentCalls: string[] = [];
  globalThis.fetch = (async (url) => {
    emptyContentCalls.push(String(url));
    if (emptyContentCalls.length === 1) return Response.json({ choices: [{ message: { content: "   " } }] });
    return Response.json({ choices: [{ message: { content: "groq-ok" } }] });
  }) as typeof fetch;

  response = await provider.createChatCompletion({
    task: "chat",
    messages: [{ role: "user", content: "ping" }],
    stream: false,
  });
  assert.equal(response.ok, true);
  assert.equal(emptyContentCalls.length, 2);

  process.env.AI_PROVIDER_TIMEOUT_MS = "1";
  const timeoutCalls: string[] = [];
  globalThis.fetch = (async (url, init) => {
    timeoutCalls.push(String(url));
    if (timeoutCalls.length === 1) {
      await new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new Error("timeout abort")), { once: true });
      });
    }
    return Response.json({ choices: [{ message: { content: "groq-ok" } }] });
  }) as typeof fetch;

  response = await provider.createChatCompletion({
    task: "chat",
    messages: [{ role: "user", content: "ping" }],
    stream: false,
  });
  assert.equal(response.ok, true);
  assert.equal(timeoutCalls.length, 2);

  delete process.env.AI_PROVIDER_TIMEOUT_MS;
  delete process.env.GROQ_API_KEY;
  delete process.env.GROQ_MODEL;
  provider = await importProvider("only-openrouter");
  const onlyOpenCalls: string[] = [];
  globalThis.fetch = (async (url) => {
    onlyOpenCalls.push(String(url));
    return Response.json({ choices: [{ message: { content: "openrouter-ok" } }] });
  }) as typeof fetch;

  response = await provider.createChatCompletion({
    task: "chat",
    messages: [{ role: "user", content: "ping" }],
    stream: false,
  });
  assert.equal(response.ok, true);
  assert.deepEqual(onlyOpenCalls, ["https://openrouter.ai/api/v1/chat/completions"]);

  process.env.GROQ_API_KEY = "groq-test";
  process.env.GROQ_MODEL = "groq-model";
  provider = await importProvider("configured-after-timeout");
  const bothFailCalls: string[] = [];
  globalThis.fetch = (async (url) => {
    bothFailCalls.push(String(url));
    if (bothFailCalls.length === 1) return new Response("boom", { status: 500 });
    return Response.json({ bogus: true });
  }) as typeof fetch;

  let thrown: unknown = null;
  try {
    await provider.createChatCompletion({
      task: "chat",
      messages: [{ role: "user", content: "ping" }],
      stream: false,
    });
  } catch (err) {
    thrown = err;
  }
  assert.ok(thrown instanceof Error, "both-fail should throw");
  assert.equal(bothFailCalls.length, 2);
  assert.ok(!String((thrown as Error).message).includes("groq-test"), "must not leak key");
  assert.ok(!String((thrown as Error).message).includes("openrouter-test"), "must not leak key");

  const modelCalls: { url: string; body: string }[] = [];
  globalThis.fetch = (async (url, init) => {
    modelCalls.push({ url: String(url), body: String(init?.body ?? "") });
    return Response.json({ choices: [{ message: { content: "ok" } }] });
  }) as typeof fetch;

  await provider.createChatCompletion({
    task: "chat",
    messages: [{ role: "user", content: "ping" }],
    stream: false,
    model: "manual-model",
  });
  assert.equal(modelCalls.length, 1);
  assert.equal(JSON.parse(modelCalls[0].body).model, "manual-model");

  const fallbackModelCalls: { url: string; body: string }[] = [];
  globalThis.fetch = (async (url, init) => {
    fallbackModelCalls.push({ url: String(url), body: String(init?.body ?? "") });
    if (fallbackModelCalls.length === 1) return new Response("boom", { status: 500 });
    return Response.json({ choices: [{ message: { content: "groq-ok" } }] });
  }) as typeof fetch;

  await provider.createChatCompletion({
    task: "chat",
    messages: [{ role: "user", content: "ping" }],
    stream: false,
    model: "manual-openrouter-model",
  });
  assert.equal(fallbackModelCalls.length, 2);
  assert.equal(JSON.parse(fallbackModelCalls[0].body).model, "manual-openrouter-model");
  assert.equal(JSON.parse(fallbackModelCalls[1].body).model, "groq-model", "groq keeps GROQ_MODEL");

  const groqFailModel: string[] = [];
  globalThis.fetch = (async (url) => {
    groqFailModel.push(String(url));
    return Response.json({ bogus: true });
  }) as typeof fetch;

  let groqThrown: unknown = null;
  try {
    await provider.createChatCompletion({
      task: "chat",
      messages: [{ role: "user", content: "ping" }],
      stream: false,
    });
  } catch (err) {
    groqThrown = err;
  }
  assert.ok(groqThrown instanceof Error, "groq invalid should throw");
  assert.equal(groqFailModel.length, 2);
  assert.ok(!String((groqThrown as Error).message).includes("groq-test"), "no leak");

} finally {
  globalThis.fetch = originalFetch;
  console.info = originalConsoleInfo;
  console.warn = originalConsoleWarn;
  process.env = originalEnv;
}

console.log("AI provider fallback checks passed");
