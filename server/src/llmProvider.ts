type ChatProvider = "openrouter" | "groq";
type ChatTask = "chat" | "classify" | "route" | "validate";

export type ChatRole = "system" | "user" | "assistant";

export interface ServerChatMessage {
  role: ChatRole;
  content: string;
}

export interface ServerChatCompletionOptions {
  messages: ServerChatMessage[];
  model?: string;
  task?: ChatTask;
  temperature?: number;
  max_tokens?: number;
  stream?: boolean;
  timeoutMs?: number;
  title?: string;
}

interface ProviderConfig {
  provider: ChatProvider;
  url: string;
  apiKey: string;
  model: string;
}

class ProviderResponseError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    public readonly detail?: string
  ) {
    super(message);
    this.name = "ProviderResponseError";
  }
}

const OPENROUTER_CHAT_URL = "https://openrouter.ai/api/v1/chat/completions";
const GROQ_CHAT_URL = "https://api.groq.com/openai/v1/chat/completions";
const DEFAULT_TIMEOUT_MS = 30_000;

function env(name: string): string {
  return process.env[name]?.trim() ?? "";
}

function getOpenRouterModel(task: ChatTask, override?: string): string {
  if (override?.trim()) return override.trim();
  if (task === "validate") {
    return env("OPENROUTER_MODEL_VALIDATE") || env("OPENROUTER_MODEL");
  }
  if (task === "classify") {
    return env("OPENROUTER_MODEL_CLASSIFY") || env("OPENROUTER_MODEL");
  }
  if (task === "route") {
    return env("OPENROUTER_MODEL_ROUTE") || env("OPENROUTER_MODEL");
  }
  return env("OPENROUTER_MODEL_CHAT") || env("OPENROUTER_MODEL");
}

function getProviderConfigs(task: ChatTask, override?: string): ProviderConfig[] {
  const configs: ProviderConfig[] = [];
  const openRouterKey = env("OPENROUTER_API_KEY");
  const openRouterModel = getOpenRouterModel(task, override);
  if (openRouterKey && openRouterModel) {
    configs.push({
      provider: "openrouter",
      url: OPENROUTER_CHAT_URL,
      apiKey: openRouterKey,
      model: openRouterModel,
    });
  }

  const groqKey = env("GROQ_API_KEY");
  const groqModel = env("GROQ_MODEL");
  if (groqKey && groqModel) {
    configs.push({
      provider: "groq",
      url: GROQ_CHAT_URL,
      apiKey: groqKey,
      model: groqModel,
    });
  }

  return configs;
}

export function isServerAiConfigured(task: ChatTask = "chat"): boolean {
  return getProviderConfigs(task).length > 0;
}

function providerLabel(provider: ChatProvider): string {
  return provider === "openrouter" ? "OpenRouter" : "Groq";
}

async function readResponseError(response: Response): Promise<string> {
  try {
    const body = (await response.clone().json()) as {
      error?: { message?: unknown };
      message?: unknown;
    };
    return String(body?.error?.message ?? body?.message ?? "").trim().slice(0, 500);
  } catch {
    try {
      return (await response.clone().text()).slice(0, 300).trim();
    } catch {
      return "";
    }
  }
}

async function assertUsableProviderResponse(
  provider: ChatProvider,
  response: Response,
  stream: boolean
): Promise<void> {
  if (!response.ok) {
    throw new ProviderResponseError(
      `${providerLabel(provider)} HTTP ${response.status}`,
      response.status,
      await readResponseError(response)
    );
  }

  if (stream) return;

  let payload: unknown;
  try {
    payload = await response.clone().json();
  } catch (error) {
    throw new ProviderResponseError(
      `${providerLabel(provider)} returned invalid JSON`,
      response.status,
      error instanceof Error ? error.message : String(error)
    );
  }

  const choices = (payload as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || choices.length === 0) {
    throw new ProviderResponseError(
      `${providerLabel(provider)} returned an invalid response`,
      response.status
    );
  }

  const firstChoice = choices[0] as { message?: { content?: unknown }; delta?: { content?: unknown } } | undefined;
  const content = firstChoice?.message?.content ?? firstChoice?.delta?.content;
  if (typeof content === "string" && content.trim() === "") {
    throw new ProviderResponseError(
      `${providerLabel(provider)} returned empty assistant content`,
      response.status
    );
  }
}

function formatProviderError(error: unknown): string {
  if (error instanceof ProviderResponseError) {
    return error.message;
  }
  if (error instanceof Error) return error.message;
  return String(error);
}

async function requestProvider(
  config: ProviderConfig,
  options: ServerChatCompletionOptions
): Promise<Response> {
  const configuredTimeoutMs = Number(env("AI_PROVIDER_TIMEOUT_MS"));
  const timeoutMs =
    options.timeoutMs ?? (Number.isFinite(configuredTimeoutMs) && configuredTimeoutMs > 0
      ? configuredTimeoutMs
      : DEFAULT_TIMEOUT_MS);
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${config.apiKey}`,
  };

  if (config.provider === "openrouter") {
    headers["HTTP-Referer"] =
      env("FRONTEND_URL") || env("PUBLIC_APP_URL") || "http://localhost:3000";
    headers["X-Title"] = options.title ?? "Vandrouka";
  }

  return fetch(config.url, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: config.model,
      messages: options.messages,
      temperature: options.temperature ?? 0.7,
      max_tokens: options.max_tokens ?? 1000,
      stream: options.stream ?? false,
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
}

export async function createServerChatCompletion(
  options: ServerChatCompletionOptions
): Promise<Response> {
  const task = options.task ?? "chat";
  const configs = getProviderConfigs(task, options.model);
  if (configs.length === 0) {
    throw new Error(
      "No AI provider configured. Set OPENROUTER_API_KEY/OPENROUTER_MODEL or GROQ_API_KEY/GROQ_MODEL."
    );
  }

  let lastError: unknown = null;
  for (const config of configs) {
    const label = providerLabel(config.provider);
    if (config.provider === "openrouter") {
      console.info("Using OpenRouter...");
    } else if (lastError) {
      console.warn("Falling back to Groq...");
    } else {
      console.info("Using Groq...");
    }

    try {
      const response = await requestProvider(config, options);
      await assertUsableProviderResponse(
        config.provider,
        response,
        options.stream ?? false
      );
      if (config.provider === "groq") {
        console.info("Groq response received.");
      }
      return response;
    } catch (error) {
      lastError = error;
      console.warn(`${label} failed: ${formatProviderError(error)}`);
    }
  }

  throw lastError instanceof Error ? lastError : new Error("All AI providers failed.");
}
