import { createHmac, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import type { Request } from "express";

/**
 * The Next.js BFF calls Express from its own address, so it passes the visitor
 * address in a signed header. Keep the names and the signed payload in sync
 * with client/src/lib/backendClientIp.ts.
 */
export const CLIENT_IP_HEADER = "x-beltrip-client-ip";
export const CLIENT_IP_SIGNATURE_HEADER = "x-beltrip-client-ip-signature";

let warnedInvalidSignature = false;

function normalizeIp(value: string | undefined): string | null {
  const ip = (value ?? "").trim().toLowerCase().replace(/^::ffff:(?=\d+\.\d+\.\d+\.\d+$)/, "");
  return isIP(ip) ? ip : null;
}

function signatureMatches(ip: string, supplied: string): boolean {
  const secret = process.env.SERVICE_TOKEN?.trim();
  if (!secret) return false;
  const expected = createHmac("sha256", secret).update(`client-ip:v1:${ip}`).digest();
  const actual = Buffer.from(supplied, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** Visitor address: the signed BFF header when it is valid, otherwise Express' own req.ip. */
export function resolveClientIp(req: Request): string {
  const forwarded = req.get(CLIENT_IP_HEADER);
  if (forwarded) {
    if (signatureMatches(forwarded, req.get(CLIENT_IP_SIGNATURE_HEADER) ?? "")) {
      const ip = normalizeIp(forwarded);
      if (ip) return ip;
    }
    if (!warnedInvalidSignature) {
      warnedInvalidSignature = true;
      console.warn("[client-ip] ignored an unsigned client address; check that SERVICE_TOKEN matches in client and server");
    }
  }
  return normalizeIp(req.ip) ?? "unknown";
}

/** One IPv6 subscriber usually owns a whole /64, so it counts as one address. */
export function clientIpBucket(ip: string): string {
  if (isIP(ip) !== 6) return ip;
  const [head = "", tail] = ip.split("%")[0]!.split("::");
  const left = head ? head.split(":") : [];
  if (tail !== undefined) {
    const right = tail ? tail.split(":") : [];
    const rightLength = right.length + (tail.includes(".") ? 1 : 0);
    while (left.length + rightLength < 8) left.push("0");
    left.push(...right);
  }
  return `${left.slice(0, 4).map((part) => parseInt(part, 16).toString(16)).join(":")}::/64`;
}
