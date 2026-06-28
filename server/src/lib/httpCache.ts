import { createHash } from "node:crypto";
import type { Request, Response } from "express";

type CacheOptions = {
  maxAgeSec: number;
  sMaxAgeSec?: number;
};

export function sendCachedJson<T>(req: Request, res: Response, body: T, options: CacheOptions): void {
  const etag =
    '"' + createHash("sha256").update(JSON.stringify(body)).digest("hex").slice(0, 16) + '"';
  res.set("ETag", etag);
  const cacheControl = options.sMaxAgeSec
    ? `public, max-age=${options.maxAgeSec}, s-maxage=${options.sMaxAgeSec}`
    : `public, max-age=${options.maxAgeSec}`;
  res.set("Cache-Control", cacheControl);

  const ifNoneMatch = req.headers["if-none-match"];
  if (ifNoneMatch === etag) {
    res.status(304).end();
    return;
  }

  res.json(body);
}
