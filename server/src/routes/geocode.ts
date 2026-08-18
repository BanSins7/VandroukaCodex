import { Router, type Request, type Response } from "express";
import { geocodeSearch, geocodeReverse } from "../lib/geocoder.js";

export const geocodeRouter = Router();

const perIpWindowMs = 60_000;
const perIpMax = 60;
const hits = new Map<string, { count: number; resetAt: number }>();

function noteHit(ip: string): boolean {
  const now = Date.now();
  const entry = hits.get(ip);
  if (!entry || entry.resetAt < now) {
    hits.set(ip, { count: 1, resetAt: now + perIpWindowMs });
    return true;
  }
  if (entry.count >= perIpMax) return false;
  entry.count += 1;
  return true;
}

function detectedHasHouse(q: string): boolean {
  return /[, ]\d+[а-яА-Яa-zA-Z\/-]?$/u.test(q) || /\b\d{1,5}\b/.test(q);
}

geocodeRouter.get("/geocode", async (req: Request, res: Response) => {
  const ip = req.ip ?? "unknown";
  if (!noteHit(ip)) {
    res.status(429).json({ error: "Too many geocoding requests" });
    return;
  }

  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
  if (!q) {
    res.status(400).json({ error: "Missing q" });
    return;
  }

  const expectedCity =
    typeof req.query.city === "string" ? req.query.city.trim() : undefined;
  const expectedStreet =
    typeof req.query.street === "string" ? req.query.street.trim() : undefined;
  const allowOutsideBelarus =
    req.query.allowOutsideBelarus === "1" || req.query.allowOutsideBelarus === "true";

  const result = await geocodeSearch(q, {
    expectedCity,
    expectedStreet,
    hasHouseNumber: detectedHasHouse(q),
    allowOutsideBelarus,
  });

  if (!result.ok) {
    res.status(200).json({ ok: false, reason: result.reason ?? "not-found" });
    return;
  }
  res.json({ ok: true, cached: !!result.cached, hit: result.hit });
});

geocodeRouter.get("/geocode/reverse", async (req: Request, res: Response) => {
  const ip = req.ip ?? "unknown";
  if (!noteHit(ip)) {
    res.status(429).json({ error: "Too many geocoding requests" });
    return;
  }

  const lat = Number(req.query.lat);
  const lon = Number(req.query.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    res.status(400).json({ error: "Missing or invalid lat/lon" });
    return;
  }

  const result = await geocodeReverse(lat, lon);
  if (!result.ok) {
    res.status(200).json({ ok: false, reason: result.reason ?? "not-found" });
    return;
  }
  res.json({ ok: true, cached: !!result.cached, hit: result.hit });
});
