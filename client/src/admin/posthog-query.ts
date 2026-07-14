export type PostHogQueryConfig = {
  host: string;
  projectId: string;
  personalApiKey: string;
};

export async function executeHogQL(
  config: PostHogQueryConfig,
  query: string,
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 3000,
): Promise<{ results?: unknown[][] }> {
  if (!config.host.trim() || !config.projectId.trim() || !config.personalApiKey.trim()) {
    throw new Error("PostHog is not configured");
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(
      `${config.host.replace(/\/$/, "")}/api/projects/${encodeURIComponent(config.projectId)}/query`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${config.personalApiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ query: { kind: "HogQLQuery", query } }),
        cache: "no-store",
        signal: controller.signal,
      },
    );
    if (!response.ok) throw new Error(`PostHog ${response.status}`);
    return (await response.json()) as { results?: unknown[][] };
  } finally {
    clearTimeout(timeout);
  }
}
