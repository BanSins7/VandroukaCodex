import assert from "node:assert/strict";

const originalEnv = { ...process.env };

delete process.env.OPENROUTER_API_KEY;
delete process.env.HCNSEC_API_KEY;
delete process.env.GROQ_API_KEY;

let provider = await import(`../src/lib/aiProvider.ts?empty=${Date.now()}`);
assert.equal(provider.isAiConfigured(), false);
assert.equal(provider.getAiConfigs().length, 0);

process.env.OPENROUTER_API_KEY = "openrouter-test";
process.env.HCNSEC_API_KEY = "hcnsec-test";
process.env.HCNSEC_MODEL = "deepseek-v4-flash";
process.env.GROQ_API_KEY = "groq-test";

provider = await import(`../src/lib/aiProvider.ts?configured=${Date.now()}`);
const configs = provider.getAiConfigs("chat");
assert.deepEqual(configs.map((config: { provider: string }) => config.provider), ["openrouter", "hcnsec", "groq"]);
assert.equal(configs[1].url, "https://api.hcnsec.cn/v1/chat/completions");
assert.equal(configs[1].model, "deepseek-v4-flash");

const calls: Array<{ url: string; body: { model: string } }> = [];
const originalFetch = globalThis.fetch;
globalThis.fetch = (async (url, init) => {
  const body = JSON.parse(String(init?.body ?? "{}"));
  calls.push({ url: String(url), body });
  if (calls.length === 1) return new Response("quota exhausted", { status: 429 });
  return Response.json({ choices: [{ message: { content: "ok" } }] });
}) as typeof fetch;

try {
  const response = await provider.createChatCompletion({
    task: "chat",
    messages: [{ role: "user", content: "ping" }],
    stream: false,
  });

  assert.equal(response.ok, true);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, "https://openrouter.ai/api/v1/chat/completions");
  assert.equal(calls[1].url, "https://api.hcnsec.cn/v1/chat/completions");
  assert.equal(calls[1].body.model, "deepseek-v4-flash");
} finally {
  globalThis.fetch = originalFetch;
  process.env = originalEnv;
}

console.log("AI provider fallback checks passed");
