import type { NextConfig } from "next";
import path from "path";
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { default: withPayload } = require("@payloadcms/next/withPayload");

const nextConfig: NextConfig = {
  // Keep standalone/build tracing inside this app even when parent folders contain lockfiles.
  outputFileTracingRoot: process.cwd(),

  // Исключаем папку server/ из компиляции Next.js
  // (это отдельный Express-сервер со своим tsconfig)
  typescript: {
    ignoreBuildErrors: false,
  },

  // Monaco editor не должен бандлиться на сервере
  serverExternalPackages: ["@monaco-editor/react", "monaco-editor"],

  // Leaflet и pdfmake требуют отключения SSR — обрабатываем через dynamic imports
  transpilePackages: ["leaflet", "react-leaflet"],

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
