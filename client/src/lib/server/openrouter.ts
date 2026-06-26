import "server-only";

const OPENROUTER_API_URL = "https://openrouter.ai/api/v1/chat/completions";
export const OPENROUTER_MODEL =
  process.env.OPENROUTER_MODEL?.trim() || "google/gemini-2.5-flash-lite";

export type OpenRouterMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

interface OpenRouterRequest {
  messages: OpenRouterMessage[];
  models?: string[];
  stream?: boolean;
  temperature?: number;
  maxCompletionTokens?: number;
  responseFormat?: { type: "json_object" };
}

export function isOpenRouterConfigured(): boolean {
  return Boolean(process.env.OPENROUTER_API_KEY);
}

export async function requestOpenRouter({
  messages,
  models,
  stream = false,
  temperature = 0.4,
  maxCompletionTokens = 1000,
  responseFormat,
}: OpenRouterRequest): Promise<Response> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) throw new Error("OPENROUTER_API_KEY is not configured");

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  const preferredModel = OPENROUTER_MODEL;
  const fallbackModel = "google/gemini-2.5-flash";

  return fetch(OPENROUTER_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
      "HTTP-Referer": appUrl,
      "X-Title": "Vandrouka Alesya",
    },
    body: JSON.stringify({
      models: models ?? (preferredModel === fallbackModel
        ? [preferredModel]
        : [preferredModel, fallbackModel]),
      messages,
      temperature,
      max_completion_tokens: maxCompletionTokens,
      stream,
      ...(responseFormat ? { response_format: responseFormat } : {}),
    }),
    signal: AbortSignal.timeout(45_000),
  });
}

export async function readOpenRouterText(response: Response): Promise<string> {
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`OpenRouter ${response.status}: ${detail.slice(0, 500)}`);
  }
  const data = await response.json();
  return data.choices?.[0]?.message?.content?.trim() ?? "";
}
