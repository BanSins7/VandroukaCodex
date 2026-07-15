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
  provider: "openrouter" | "hcnsec" | "groq";
}

const TASK_MODELS: Record<AiTask, string> = {
  classify: process.env.OPENROUTER_MODEL_CLASSIFY?.trim() || "google/gemini-2.5-flash",
  chat: process.env.OPENROUTER_MODEL_CHAT?.trim() || "anthropic/claude-sonnet-4",
  route: process.env.OPENROUTER_MODEL_ROUTE?.trim() || "anthropic/claude-sonnet-4",
  embed: process.env.RAG_EMBEDDING_MODEL?.trim() || "openai/text-embedding-3-small",
};

const DEFAULT_MODEL = process.env.OPENROUTER_MODEL?.trim() || "google/gemini-2.5-flash";
const HCNSEC_BASE_URL = (process.env.HCNSEC_BASE_URL?.trim() || "https://api.hcnsec.cn").replace(/\/+$/, "");
const HCNSEC_CHAT_URL = `${HCNSEC_BASE_URL}/v1/chat/completions`;
const HCNSEC_MODEL = process.env.HCNSEC_MODEL?.trim() || "deepseek-v4-flash";

export function getAiConfigs(task: AiTask = "chat"): AiConfig[] {
  const configs: AiConfig[] = [];
  const openRouterKey = process.env.OPENROUTER_API_KEY?.trim();
  if (openRouterKey) {
    configs.push({
      apiKey: openRouterKey,
      url: "https://openrouter.ai/api/v1/chat/completions",
      model: TASK_MODELS[task] ?? DEFAULT_MODEL,
      provider: "openrouter",
    });
  }

  const hcnsecKey = process.env.HCNSEC_API_KEY?.trim();
  if (hcnsecKey) {
    configs.push({
      apiKey: hcnsecKey,
      url: HCNSEC_CHAT_URL,
      model: HCNSEC_MODEL,
      provider: "hcnsec",
    });
  }

  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (groqKey) {
    configs.push({
      apiKey: groqKey,
      url: "https://api.groq.com/openai/v1/chat/completions",
      model: process.env.GROQ_MODEL?.trim() || "llama-3.3-70b-versatile",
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
  const configs = getAiConfigs(options.task ?? "chat");
  if (!configs.length) {
    throw new Error("No AI API key configured (OPENROUTER_API_KEY, HCNSEC_API_KEY, or GROQ_API_KEY)");
  }

  let lastResponse: Response | null = null;
  let lastError: unknown = null;

  for (const config of configs) {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.apiKey}`,
    };

    if (config.provider === "openrouter") {
      headers["HTTP-Referer"] = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
      headers["X-Title"] = "Vandrouka";
    }

    try {
      const response = await fetch(config.url, {
        method: "POST",
        headers,
        body: JSON.stringify({
          model: options.model ?? config.model,
          messages: options.messages,
          temperature: options.temperature,
          max_tokens: options.max_tokens,
          stream: options.stream ?? false,
        }),
      });

      if (response.ok || config === configs[configs.length - 1]) {
        return response;
      }

      lastResponse = response;
      console.warn(`[aiProvider] ${config.provider} returned ${response.status}; trying next provider`);
    } catch (error) {
      lastError = error;
      if (config === configs[configs.length - 1]) {
        throw error;
      }
      console.warn(`[aiProvider] ${config.provider} request failed; trying next provider`);
    }
  }

  if (lastResponse) return lastResponse;
  throw lastError instanceof Error ? lastError : new Error("AI provider request failed");
}
