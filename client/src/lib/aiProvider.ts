export type ChatRole = "system" | "user" | "assistant";

export interface ChatMessage {
  role: ChatRole;
  content: string;
}

export type AiTask = "classify" | "chat" | "route" | "embed";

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
  provider: "openrouter" | "groq";
}

const TASK_MODELS: Record<AiTask, string> = {
  classify: process.env.OPENROUTER_MODEL_CLASSIFY?.trim() || process.env.OPENROUTER_MODEL?.trim() || "",
  chat: process.env.OPENROUTER_MODEL_CHAT?.trim() || process.env.OPENROUTER_MODEL?.trim() || "",
  route: process.env.OPENROUTER_MODEL_ROUTE?.trim() || process.env.OPENROUTER_MODEL?.trim() || "",
  embed: process.env.RAG_EMBEDDING_MODEL?.trim() || "",
};

const OPENROUTER_CHAT_URL = "https://openrouter.ai/api/v1/chat/completions";
const GROQ_CHAT_URL = "https://api.groq.com/openai/v1/chat/completions";
const DEFAULT_TIMEOUT_MS = 30_000;

function getRequestTimeoutMs(): number {
  const parsed = Number.parseInt(process.env.AI_PROVIDER_TIMEOUT_MS?.trim() ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_TIMEOUT_MS;
}

export function getAiConfigs(task: AiTask = "chat", modelOverride?: string): AiConfig[] {
  const configs: AiConfig[] = [];
  const openRouterKey = process.env.OPENROUTER_API_KEY?.trim();
  const openRouterModel = modelOverride?.trim() || TASK_MODELS[task];
  if (openRouterKey && openRouterModel) {
    configs.push({
      apiKey: openRouterKey,
      url: OPENROUTER_CHAT_URL,
      model: openRouterModel,
      provider: "openrouter",
    });
  }

  const groqKey = process.env.GROQ_API_KEY?.trim();
  const groqModel = process.env.GROQ_MODEL?.trim();
  if (groqKey && groqModel) {
    configs.push({
      apiKey: groqKey,
      url: GROQ_CHAT_URL,
      model: groqModel,
      provider: "groq",
    });
  }

  return configs;
}

export function getAiConfig(task: AiTask = "chat"): AiConfig | null {
  return getAiConfigs(task)[0] ?? null;
}

export function isAiConfigured(): boolean {
  return getAiConfig() !== null;
}

export async function createChatCompletion(options: ChatCompletionOptions): Promise<Response> {
  const configs = getAiConfigs(options.task ?? "chat", options.model);
  if (!configs.length) {
    throw new Error("No AI API key/model configured (OPENROUTER_API_KEY + OPENROUTER_MODEL or GROQ_API_KEY + GROQ_MODEL)");
  }

  let lastError: unknown = null;

  for (const config of configs) {
    console.info(`Using ${formatProviderName(config.provider)}...`);

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.apiKey}`,
    };

    if (config.provider === "openrouter") {
      headers["HTTP-Referer"] = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
      headers["X-Title"] = "Vandrouka";
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), getRequestTimeoutMs());
      let response: Response;
      try {
        response = await fetch(config.url, {
          method: "POST",
          signal: controller.signal,
          headers,
          body: JSON.stringify({
            model: config.model,
            messages: options.messages,
            temperature: options.temperature,
            max_tokens: options.max_tokens,
            stream: options.stream ?? false,
          }),
        });
      } finally {
        clearTimeout(timeout);
      }

      await assertUsableProviderResponse(config, response, options.stream ?? false);
      if (config.provider === "groq") {
        console.info("Groq response received.");
      }
      return response;
    } catch (error) {
      lastError = error;
      console.warn(`${formatProviderName(config.provider)} failed: ${formatProviderError(error)}`);
      if (config.provider === "openrouter" && configs.some((provider) => provider.provider === "groq")) {
        console.warn("Falling back to Groq...");
        continue;
      }
      if (config.provider === "groq") {
        throw error;
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error("AI provider request failed");
}

class ProviderResponseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProviderResponseError";
  }
}

async function assertUsableProviderResponse(config: AiConfig, response: Response, stream: boolean): Promise<void> {
  if (!response.ok) {
    const message = await readResponseError(response);
    throw new ProviderResponseError(`${response.status} ${response.statusText}${message ? `: ${message}` : ""}`);
  }

  if (stream) return;

  let body: unknown;
  try {
    body = await response.clone().json();
  } catch (error) {
    if (error instanceof ProviderResponseError) throw error;
    throw new ProviderResponseError(`invalid upstream response from ${formatProviderName(config.provider)}`);
  }

  const choices = (body as { choices?: unknown })?.choices;
  if (!Array.isArray(choices) || choices.length === 0) {
    throw new ProviderResponseError(`invalid upstream response from ${formatProviderName(config.provider)}: missing choices`);
  }

  const firstChoice = choices[0] as { message?: { content?: unknown }; delta?: { content?: unknown } } | undefined;
  const content = firstChoice?.message?.content ?? firstChoice?.delta?.content;
  if (typeof content !== "string" || content.trim() === "") {
    throw new ProviderResponseError(`invalid upstream response from ${formatProviderName(config.provider)}: empty assistant content`);
  }
}

async function readResponseError(response: Response): Promise<string> {
  try {
    const body = await response.clone().json();
    return String(body?.error?.message ?? body?.message ?? "").trim();
  } catch {
    try {
      return (await response.clone().text()).slice(0, 300).trim();
    } catch {
      return "";
    }
  }
}

function formatProviderName(provider: AiConfig["provider"]): string {
  return provider === "openrouter" ? "OpenRouter" : "Groq";
}

function formatProviderError(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}
