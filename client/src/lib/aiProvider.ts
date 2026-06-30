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
  classify: process.env.OPENROUTER_MODEL_CLASSIFY?.trim() || "google/gemini-2.5-flash",
  chat: process.env.OPENROUTER_MODEL_CHAT?.trim() || "anthropic/claude-sonnet-4",
  route: process.env.OPENROUTER_MODEL_ROUTE?.trim() || "anthropic/claude-sonnet-4",
  embed: process.env.RAG_EMBEDDING_MODEL?.trim() || "openai/text-embedding-3-small",
};

const DEFAULT_MODEL = process.env.OPENROUTER_MODEL?.trim() || "google/gemini-2.5-flash";

export function getAiConfig(task: AiTask = "chat"): AiConfig | null {
  const openRouterKey = process.env.OPENROUTER_API_KEY?.trim();
  if (openRouterKey) {
    return {
      apiKey: openRouterKey,
      url: "https://openrouter.ai/api/v1/chat/completions",
      model: TASK_MODELS[task] ?? DEFAULT_MODEL,
      provider: "openrouter",
    };
  }

  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (groqKey) {
    return {
      apiKey: groqKey,
      url: "https://api.groq.com/openai/v1/chat/completions",
      model: process.env.GROQ_MODEL?.trim() || "llama-3.3-70b-versatile",
      provider: "groq",
    };
  }

  return null;
}

export function isAiConfigured(): boolean {
  return getAiConfig() !== null;
}

export async function createChatCompletion(options: ChatCompletionOptions): Promise<Response> {
  const config = getAiConfig(options.task ?? "chat");
  if (!config) {
    throw new Error("No AI API key configured (OPENROUTER_API_KEY or GROQ_API_KEY)");
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${config.apiKey}`,
  };

  if (config.provider === "openrouter") {
    headers["HTTP-Referer"] = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
    headers["X-Title"] = "Vandrouka";
  }

  return fetch(config.url, {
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
}
