import { NextResponse, type NextRequest } from "next/server";
import { SUPPORTED_LOCALES } from "@/i18n/locales";

const PUBLIC_FILE = /\.(.*)$/;

const AI_RATE_LIMIT_WINDOW_MS = 60_000;
const AI_RATE_LIMIT_MAX = 20;

const aiRateMap = new Map<string, { count: number; resetAt: number }>();

function checkAiRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = aiRateMap.get(ip);
  if (!entry || now > entry.resetAt) {
    aiRateMap.set(ip, { count: 1, resetAt: now + AI_RATE_LIMIT_WINDOW_MS });
    return true;
  }
  if (entry.count >= AI_RATE_LIMIT_MAX) return false;
  entry.count += 1;
  return true;
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const requestHeaders = new Headers(request.headers);

  if (
    pathname.startsWith("/api") ||
    pathname.startsWith("/_next") ||
    pathname === "/favicon.ico" ||
    pathname === "/robots.txt" ||
    pathname === "/sitemap.xml" ||
    PUBLIC_FILE.test(pathname)
  ) {
    if (pathname.startsWith("/api/ai")) {
      const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
        ?? request.headers.get("x-real-ip")
        ?? "anonymous";
      if (!checkAiRateLimit(ip)) {
        return new NextResponse(
          JSON.stringify({ error: "Too many AI requests. Try again in a minute." }),
          { status: 429, headers: { "Content-Type": "application/json" } }
        );
      }
    }
    return NextResponse.next();
  }

  // IP allowlist for /admin — reject non-allowlisted addresses
  if (pathname.startsWith("/admin")) {
    const allowedIps = (process.env.ADMIN_ALLOWED_IPS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    if (allowedIps.length > 0) {
      const forwardedFor = request.headers.get("x-forwarded-for");
      const realIp = request.headers.get("x-real-ip");
      const clientIp = (forwardedFor?.split(",")[0] ?? realIp ?? "").trim();
      const allowed = allowedIps.some((entry) => {
        // Support exact IP or simple prefix (e.g. "192.168.1." matches any .x)
        if (entry.endsWith("/32")) return clientIp === entry.slice(0, -3);
        if (entry.includes("/")) {
          // Basic CIDR: compare bit-by-bit up to prefix length
          const [network, bits] = entry.split("/");
          const prefixLen = parseInt(bits, 10);
          const ipToInt = (ip: string) =>
            ip.split(".").reduce((acc, oct) => (acc << 8) | parseInt(oct, 10), 0) >>> 0;
          const mask = prefixLen === 0 ? 0 : (0xffffffff << (32 - prefixLen)) >>> 0;
          return (ipToInt(clientIp) & mask) === (ipToInt(network) & mask);
        }
        return clientIp === entry;
      });
      if (!allowed) {
        return new NextResponse("Forbidden", { status: 403 });
      }
    }
    return NextResponse.next();
  }

  // NB: /dashboard is intentionally NOT gated here. The route builder must be
  // usable by guests without registration. Authentication is enforced
  // client-side (DashboardShell auto-creates a guest session) and per-action
  // (AuthRequiredModal) for protected features (groups, PDF export, booking,
  // cloud save). Sensitive data stays protected by the backend JWT.

  const firstSegment = pathname.split("/").filter(Boolean)[0];

  if (SUPPORTED_LOCALES.includes(firstSegment as (typeof SUPPORTED_LOCALES)[number])) {
    requestHeaders.set("x-vandrouka-locale", firstSegment);
    const url = request.nextUrl.clone();
    url.pathname = pathname.replace(new RegExp(`^/${firstSegment}(?=/|$)`), "") || "/";

    // Behind TLS-terminating proxies Next can combine the forwarded `https`
    // protocol with its internal `localhost:3000` host. Rewriting that URL
    // makes Next attempt TLS against its plain-HTTP listener and returns 500.
    // Public hosts must retain HTTPS; only normalize loopback rewrites.
    if (url.hostname === "localhost" || url.hostname === "127.0.0.1") {
      url.protocol = "http:";
    }
    const response = NextResponse.rewrite(url, { request: { headers: requestHeaders } });
    response.cookies.set("vandrouka.language", firstSegment, {
      path: "/",
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 365,
    });
    return response;
  }

  // A localized rewrite passes through middleware a second time without the
  // locale path segment. Preserve the explicit URL locale from that first pass
  // instead of replacing it with the previous cookie value.
  const forwardedLocale = request.headers.get("x-vandrouka-locale");
  requestHeaders.set(
    "x-vandrouka-locale",
    SUPPORTED_LOCALES.includes(forwardedLocale as (typeof SUPPORTED_LOCALES)[number])
      ? forwardedLocale!
      : request.cookies.get("vandrouka.language")?.value ?? "ru",
  );
  return NextResponse.next({ request: { headers: requestHeaders } });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
