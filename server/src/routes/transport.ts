import { Router } from "express";
import { fetchTransportBetween } from "../rag/transportContext.js";

export const transportRouter = Router();

type PublicTransportType = "train" | "bus" | "flight" | "suburban" | "unknown";

function normalizeType(value: string): PublicTransportType {
  if (value === "train") return "train";
  if (value === "bus") return "bus";
  if (value === "plane" || value === "flight") return "flight";
  if (value === "suburban") return "suburban";
  return "unknown";
}

transportRouter.get("/yandex/route", async (req, res) => {
  const from = String(req.query.from ?? req.query.fromPointId ?? "").trim();
  const to = String(req.query.to ?? req.query.toPointId ?? "").trim();
  const date = String(req.query.date ?? "").trim() || undefined;
  const transportTypes = String(req.query.transportTypes ?? req.query.transportType ?? "train,bus,suburban").trim();

  if (!from || !to) {
    return res.status(400).json({
      source: "yandex-rasp",
      error: "YANDEX_RASP_BAD_REQUEST",
      message: "Both from and to are required",
      options: [],
    });
  }

  try {
    const leg = await fetchTransportBetween(from, to, date, transportTypes);
    if (!leg) {
      return res.status(503).json({
        source: "yandex-rasp",
        from,
        to,
        date: date ?? new Date().toISOString().slice(0, 10),
        error: "YANDEX_RASP_API_KEY_NOT_CONFIGURED",
        message: "Yandex Rasp API is not configured",
        options: [],
      });
    }

    if (leg.options.length === 0) {
      return res.status(404).json({
        source: "yandex-rasp",
        from,
        to,
        date: date ?? new Date().toISOString().slice(0, 10),
        error: "YANDEX_ROUTE_NOT_FOUND",
        message: "No public transport options found",
        options: [],
      });
    }

    const transportType = normalizeType(leg.mode);
    return res.json({
      source: "yandex-rasp",
      from,
      to,
      date: date ?? new Date().toISOString().slice(0, 10),
      options: leg.options.map((option, index) => ({
        id: `${transportType}-${option.number ?? index}-${option.departure ?? index}`,
        transportType,
        title: option.title,
        fromTitle: from,
        toTitle: to,
        departureTime: option.departure,
        arrivalTime: option.arrival,
        durationMinutes: leg.durationMinutes,
        price: option.price,
        currency: "BYN",
        carrier: null,
        number: option.number,
        sourceUrl: null,
        canBookDirectly: false,
        actionLabel: "Open schedule",
        hasTransfers: false,
      })),
    });
  } catch (error) {
    console.error("[transport] Yandex route failed:", error);
    return res.status(502).json({
      source: "yandex-rasp",
      from,
      to,
      date: date ?? new Date().toISOString().slice(0, 10),
      error: "YANDEX_RASP_UPSTREAM_ERROR",
      message: "Yandex transport request failed",
      options: [],
    });
  }
});
