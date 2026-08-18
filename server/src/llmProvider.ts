import { openRouterEndpoint } from "./openRouterEndpoint.js";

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

const DEFAULT_OPENROUTER_MODEL = "google/gemini-3.1-flash-lite";
const DEFAULT_TIMEOUT_MS = 30_000;

function env(name: string): string {
  return process.env[name]?.trim() ?? "";
}

function getOpenRouterModel(task: ChatTask, override?: string): string {
  if (override?.trim()) return override.trim();
  if (task === "validate") {
    return env("OPENROUTER_MODEL_VALIDATE") || env("OPENROUTER_MODEL") || DEFAULT_OPENROUTER_MODEL;
  }
  if (task === "classify") {
    return env("OPENROUTER_MODEL_CLASSIFY") || env("OPENROUTER_MODEL") || DEFAULT_OPENROUTER_MODEL;
  }
  if (task === "route") {
    return env("OPENROUTER_MODEL_ROUTE") || env("OPENROUTER_MODEL") || DEFAULT_OPENROUTER_MODEL;
  }
  return env("OPENROUTER_MODEL_CHAT") || env("OPENROUTER_MODEL") || DEFAULT_OPENROUTER_MODEL;
}

function getProviderConfig(task: ChatTask, override?: string): ProviderConfig | null {
  const openRouterKey = env("OPENROUTER_API_KEY");
  if (!openRouterKey) return null;
  return {
    url: openRouterEndpoint("chat/completions"),
    apiKey: openRouterKey,
    model: getOpenRouterModel(task, override),
  };
}

export function isServerAiConfigured(task: ChatTask = "chat"): boolean {
  return getProviderConfig(task) !== null;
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
  response: Response,
  stream: boolean
): Promise<void> {
  if (!response.ok) {
    throw new ProviderResponseError(
      `OpenRouter HTTP ${response.status}`,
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
      "OpenRouter returned invalid JSON",
      response.status,
      error instanceof Error ? error.message : String(error)
    );
  }

  const choices = (payload as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || choices.length === 0) {
    throw new ProviderResponseError(
      "OpenRouter returned an invalid response",
      response.status
    );
  }

  const firstChoice = choices[0] as { message?: { content?: unknown }; delta?: { content?: unknown } } | undefined;
  const content = firstChoice?.message?.content ?? firstChoice?.delta?.content;
  if (typeof content === "string" && content.trim() === "") {
    throw new ProviderResponseError(
      "OpenRouter returned empty assistant content",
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

  headers["HTTP-Referer"] =
    env("FRONTEND_URL") || env("PUBLIC_APP_URL") || "http://localhost:3000";
  headers["X-Title"] = options.title ?? "Vandrouka";

  return fetch(config.url, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: config.model,
      messages: options.messages,
      temperature: options.temperature ?? 0.7,
      max_tokens: options.max_tokens ?? 1000,
      stream: options.stream ?? false,
      response_format:
        options.task && options.task !== "chat" && !options.stream
          ? { type: "json_object" }
          : undefined,
      provider: {
        allow_fallbacks: true,
        require_parameters: (options.task ?? "chat") !== "chat",
        data_collection: "deny",
      },
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
}

export async function createServerChatCompletion(
  options: ServerChatCompletionOptions
): Promise<Response> {
  const task = options.task ?? "chat";
  const config = getProviderConfig(task, options.model);
  if (!config) {
    throw new Error("OpenRouter is not configured. Set OPENROUTER_API_KEY.");
  }

  console.info("Using OpenRouter...");
  try {
    const response = await requestProvider(config, options);
    await assertUsableProviderResponse(response, options.stream ?? false);
    return response;
  } catch (error) {
    console.warn(`OpenRouter failed: ${formatProviderError(error)}`);
    throw error;
  }
}
