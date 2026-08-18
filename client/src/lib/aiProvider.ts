export type ChatRole = "system" | "user" | "assistant";

export interface ChatMessage {
  role: ChatRole;
  content: string;
}

export type AiTask = "classify" | "chat" | "route";

export interface ChatCompletionOptions {
  messages: ChatMessage[];
  temperature?: number;
  max_tokens?: number;
  stream?: boolean;
  model?: string;
  task?: AiTask;
}

interface AiConfig {
  apiKey: string;
  url: string;
  model: string;
  provider: "openrouter";
}

const DEFAULT_MODEL = "google/gemini-3.1-flash-lite";
const OPENROUTER_CHAT_URL = "https://openrouter.ai/api/v1/chat/completions";
const LOCAL_QA_HOSTS = new Set(["127.0.0.1", "localhost", "::1"]);

function openRouterChatUrl(): string {
  const qaBaseUrl = process.env.APP_ENV === "qa"
    ? process.env.OPENROUTER_BASE_URL?.trim()
    : "";
  if (!qaBaseUrl) return OPENROUTER_CHAT_URL;
  const base = new URL(qaBaseUrl.endsWith("/") ? qaBaseUrl : `${qaBaseUrl}/`);
  if (base.protocol !== "http:" || !LOCAL_QA_HOSTS.has(base.hostname.toLowerCase())) {
    throw new Error("QA OpenRouter override must use loopback HTTP");
  }
  return new URL("chat/completions", base).toString();
}

const TASK_MODELS: Record<AiTask, string> = {
  classify:
    process.env.OPENROUTER_MODEL_CLASSIFY?.trim()
    || process.env.OPENROUTER_MODEL?.trim()
    || DEFAULT_MODEL,
  chat:
    process.env.OPENROUTER_MODEL_CHAT?.trim()
    || process.env.OPENROUTER_MODEL?.trim()
    || DEFAULT_MODEL,
  route:
    process.env.OPENROUTER_MODEL_ROUTE?.trim()
    || process.env.OPENROUTER_MODEL?.trim()
    || DEFAULT_MODEL,
};

export function getAiConfig(task: AiTask = "chat"): AiConfig | null {
  const openRouterKey = process.env.OPENROUTER_API_KEY?.trim();
  if (!openRouterKey) return null;
  return {
    apiKey: openRouterKey,
    url: openRouterChatUrl(),
    model: TASK_MODELS[task],
    provider: "openrouter",
  };
}

function backendAiProxyConfig(): { url: string; token: string } | null {
  const token = process.env.SERVICE_TOKEN?.trim();
  if (!token) return null;
  const origin = (process.env.BACKEND_URL ?? "http://localhost:4000").trim().replace(/\/$/, "");
  if (!origin) return null;
  return { url: `${origin}/api/internal/ai/chat-completions`, token };
}

export function isAiConfigured(): boolean {
  return backendAiProxyConfig() !== null || getAiConfig() !== null;
}

export async function createChatCompletion(options: ChatCompletionOptions): Promise<Response> {
  const task = options.task ?? "chat";

  // Alesya/classification routes run server-side in Next. For non-streaming
  // completions, use the backend's canonical OpenRouter credentials so prod has
  // one AI configuration instead of two independently drifting keys.
  if (!options.stream) {
    const proxy = backendAiProxyConfig();
    if (proxy) {
      return fetch(proxy.url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-service-token": proxy.token,
        },
        body: JSON.stringify({
          task,
          model: options.model,
          messages: options.messages,
          temperature: options.temperature,
          max_tokens: options.max_tokens,
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(35_000),
      });
    }
  }

  const config = getAiConfig(task);
  if (!config) {
    throw new Error("OpenRouter is not configured. Set OPENROUTER_API_KEY or SERVICE_TOKEN/BACKEND_URL.");
  }

  return fetch(config.url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.apiKey}`,
      "HTTP-Referer": process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
      "X-Title": "Vandrouka",
    },
    body: JSON.stringify({
      model: options.model ?? config.model,
      messages: options.messages,
      temperature: options.temperature,
      max_tokens: options.max_tokens,
      stream: options.stream ?? false,
      response_format:
        task !== "chat" && !options.stream
          ? { type: "json_object" }
          : undefined,
      provider: {
        // Let OpenRouter fail over to another healthy provider for the same model.
        // Chat does not need strict parameter matching; classify/route do because
        // they request structured JSON output.
        allow_fallbacks: true,
        require_parameters: task !== "chat",
        data_collection: "deny",
      },
    }),
  });
}
