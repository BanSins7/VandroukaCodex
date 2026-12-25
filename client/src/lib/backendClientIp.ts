import { createHmac } from "node:crypto";
import { isIP } from "node:net";

/**
 * Server-only. Express sees the address of this Next.js process, so BFF routes
 * pass the visitor address in a signed header. Keep the names and the signed
 * payload in sync with server/src/lib/clientIp.ts.
 */
const CLIENT_IP_HEADER = "x-beltrip-client-ip";
const CLIENT_IP_SIGNATURE_HEADER = "x-beltrip-client-ip-signature";

let warnedMissingToken = false;

function visitorIp(headers: Headers): string | null {
  // Nginx overwrites X-Real-IP and appends the peer to X-Forwarded-For. Only the
  // last forwarded entry comes from the proxy; earlier ones can be sent by anyone.
  const candidate = headers.get("x-real-ip") ?? headers.get("x-forwarded-for")?.split(",").at(-1);
  const ip = (candidate ?? "").trim().toLowerCase().replace(/^::ffff:(?=\d+\.\d+\.\d+\.\d+$)/, "");
  return isIP(ip) ? ip : null;
}

/** Headers to add to a BFF request to Express so that limits apply to the visitor. */
export function clientIpHeaders(req: { headers: Headers }): Record<string, string> {
  const ip = visitorIp(req.headers);
  const secret = process.env.SERVICE_TOKEN?.trim();
  if (!secret && !warnedMissingToken) {
    warnedMissingToken = true;
    console.warn("[client-ip] SERVICE_TOKEN is not set; Express cannot tell visitors apart");
  }
  if (!ip || !secret) return {};
  return {
    [CLIENT_IP_HEADER]: ip,
    [CLIENT_IP_SIGNATURE_HEADER]: createHmac("sha256", secret).update(`client-ip:v1:${ip}`).digest("hex"),
  };
}
