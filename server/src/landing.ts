import fs from "node:fs";
import path from "node:path";
import type { Express, Request, Response, NextFunction } from "express";
import express from "express";

const RESERVED_PREFIXES = ["/api", "/uploads", "/ws"];

function isReservedPath(urlPath: string): boolean {
  return RESERVED_PREFIXES.some((prefix) => urlPath === prefix || urlPath.startsWith(`${prefix}/`));
}

export function mountLanding(app: Express): boolean {
  const enabled = process.env.LANDING_ENABLED !== "false";
  const distDir = path.resolve(process.cwd(), "landing/dist");
  const indexFile = path.join(distDir, "index.html");

  if (!enabled) {
    console.log("[landing] disabled via LANDING_ENABLED=false");
    return false;
  }
  if (!fs.existsSync(indexFile)) {
    console.log("[landing] dist not found — run npm run build:landing");
    return false;
  }

  app.use(
    express.static(distDir, {
      maxAge: "7d",
      index: false,
      setHeaders(res, filePath) {
        if (filePath.endsWith(".webm")) {
          res.setHeader("Cache-Control", "public, max-age=2592000, immutable");
        }
      },
    })
  );

  app.get("*", (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== "GET" && req.method !== "HEAD") return next();
    if (isReservedPath(req.path)) return next();
    if (path.extname(req.path)) return next();
    res.sendFile(indexFile);
  });

  console.log(`[landing] serving static SPA from ${distDir}`);
  return true;
}
