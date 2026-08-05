import net from "node:net";

type ReachabilityCache = {
  checkedAt: number;
  ok: boolean;
};

let reachabilityCache: ReachabilityCache | null = null;

export async function isPayloadDatabaseReachable(timeoutMs = 900) {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) return false;

  let parsed: URL;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    return false;
  }

  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") return true;

  const now = Date.now();
  if (reachabilityCache && now - reachabilityCache.checkedAt < (reachabilityCache.ok ? 30_000 : 3_000)) {
    return reachabilityCache.ok;
  }

  const port = Number(parsed.port || 5432);
  const host = parsed.hostname;

  const ok = await new Promise<boolean>((resolve) => {
    const socket = net.createConnection({ host, port });
    const finish = (reachable: boolean) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(reachable);
    };

    socket.setTimeout(timeoutMs);
    socket.once("connect", () => finish(true));
    socket.once("timeout", () => finish(false));
    socket.once("error", () => finish(false));
  });

  reachabilityCache = { checkedAt: now, ok };
  return ok;
}
