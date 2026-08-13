import crypto from "node:crypto";
import { openRouterEndpoint } from "../openRouterEndpoint.js";

const EMBEDDING_DIM = 1536;

export function contentHash(text: string): string {
  return crypto.createHash("sha256").update(text).digest("hex");
}

function getEmbeddingConfig(): { url: string; apiKey: string; model: string } | null {
  const openRouterKey = process.env.OPENROUTER_API_KEY?.trim();
  if (!openRouterKey) return null;
  return {
    url: openRouterEndpoint("embeddings"),
    apiKey: openRouterKey,
    model: process.env.RAG_EMBEDDING_MODEL?.trim() || "openai/text-embedding-3-small",
  };
}

export function isEmbeddingConfigured(): boolean {
  return getEmbeddingConfig() !== null;
}

export async function embedText(text: string): Promise<number[] | null> {
  const config = getEmbeddingConfig();
  if (!config) return null;

  const trimmed = text.trim().slice(0, 8000);
  if (!trimmed) return null;

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${config.apiKey}`,
  };

  headers["HTTP-Referer"] = process.env.FRONTEND_URL ?? "http://localhost:3000";
  headers["X-Title"] = "Vandrouka RAG";

  const res = await fetch(config.url, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: config.model,
      input: trimmed,
      provider: {
        allow_fallbacks: false,
        require_parameters: true,
        data_collection: "deny",
      },
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    console.warn("[rag] embedding API error:", res.status, err.slice(0, 200));
    return null;
  }

  const data = (await res.json()) as { data?: Array<{ embedding?: number[] }> };
  const vector = data.data?.[0]?.embedding;
  if (!vector || vector.length !== EMBEDDING_DIM) {
    console.warn("[rag] unexpected embedding dimension:", vector?.length);
    return null;
  }

  return vector;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i]! * b[i]!;
    na += a[i]! * a[i]!;
    nb += b[i]! * b[i]!;
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom > 0 ? dot / denom : 0;
}

export function vectorLiteral(values: number[]): string {
  return `[${values.join(",")}]`;
}
