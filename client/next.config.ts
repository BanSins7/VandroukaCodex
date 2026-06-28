import type { NextConfig } from "next";
import path from "path";
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { default: withPayload } = require("@payloadcms/next/withPayload");

const BACKEND_URL = (process.env.BACKEND_URL ?? "http://localhost:4000").replace(/\/$/, "");
const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "/remote-api";
const WS_URL =
  process.env.NEXT_PUBLIC_WS_URL ??
  BACKEND_URL.replace(/^http/, "ws") + "/ws";

const nextConfig: NextConfig = {
  // Monorepo: keep chunk tracing scoped to the Next app (avoids stale vendor-chunks after .next wipe).
  outputFileTracingRoot: path.join(process.cwd()),
  env: {
    NEXT_PUBLIC_API_URL: API_URL,
    NEXT_PUBLIC_WS_URL: WS_URL,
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
