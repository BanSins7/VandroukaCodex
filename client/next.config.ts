import type { NextConfig } from "next";
import path from "path";
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { default: withPayload } = require("@payloadcms/next/withPayload");

const BACKEND_URL = (process.env.BACKEND_URL ?? "http://localhost:4000").replace(/\/$/, "");
const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "/remote-api";
const WS_URL =
  process.env.NEXT_PUBLIC_WS_URL ??
  BACKEND_URL.replace(/^http/, "ws") + "/ws";
const CSP_UPGRADE_DIRECTIVE = process.env.NODE_ENV === "production"
  ? "; upgrade-insecure-requests"
  : "";

const SECURITY_HEADERS = [
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self)" },
  {
    key: "Content-Security-Policy",
    value: `default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://api-maps.yandex.ru https://yastatic.net; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: blob: https:; font-src 'self' data: https://fonts.gstatic.com; connect-src 'self' https: wss: ws:; frame-src 'self' https://yandex.ru https://*.yandex.ru https://yandex.com https://*.yandex.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self' https://accounts.google.com${CSP_UPGRADE_DIRECTIVE}`,
  },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Keep development chunks separate from production build artifacts.
  // This prevents a running dev/QA server from corrupting `.next` while
  // `next build`/`next start` is used in another terminal.
  distDir: process.env.NODE_ENV === "development" ? ".next-dev" : ".next",
  // Monorepo: keep chunk tracing scoped to the Next app (avoids stale vendor-chunks after .next wipe).
  outputFileTracingRoot: path.join(process.cwd()),
  env: {
    NEXT_PUBLIC_API_URL: API_URL,
    NEXT_PUBLIC_WS_URL: WS_URL,
  },
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
  async rewrites() {
    return [
      // Fallback same-origin proxy (legacy /remote-api callers, SSR tools).
      { source: "/remote-api/:path*", destination: `${BACKEND_URL}/api/:path*` },
      { source: "/uploads/:path*", destination: `${BACKEND_URL}/uploads/:path*` },
    ];
  },
  // Исключаем папку server/ из компиляции Next.js
  // (это отдельный Express-сервер со своим tsconfig)
  typescript: {
    ignoreBuildErrors: false,
  },

  // Monaco editor не должен бандлиться на сервере
  serverExternalPackages: ["@monaco-editor/react", "monaco-editor"],

  // Leaflet и pdfmake требуют отключения SSR — обрабатываем через dynamic imports
  transpilePackages: ["leaflet", "react-leaflet", "@emoji-mart/react", "emoji-mart"],

  // Разрешаем внешние изображения
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "api.dicebear.com" },
      { protocol: "https", hostname: "images.unsplash.com" },
      { protocol: "https", hostname: "upload.wikimedia.org" },
    ],
  },

  // SCSS: путь к глобальным переменным для всех модулей
  sassOptions: {
    includePaths: [path.join(process.cwd(), "src/styles")],
  },

  webpack(config) {
    config.resolve.fallback = {
      ...config.resolve.fallback,
      fs: false,
    };
    return config;
  },
};

export default withPayload(nextConfig);
