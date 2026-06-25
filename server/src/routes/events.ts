import { Router } from "express";
import { aggregateEvents } from "../services/events/eventsAggregator";
import type { EventsQuery } from "../services/events/eventTypes";

const router = Router();

router.get("/", async (req, res) => {
  try {
    const query: EventsQuery = {
      city: req.query.city as string,
      dateFrom: req.query.dateFrom as string,
      dateTo: req.query.dateTo as string,
      month: req.query.month as string,
      category: req.query.category as string,
      source: req.query.source as string,
      lang: req.query.lang as string,
    };

    const result = await aggregateEvents(query);
    res.json(result);
  } catch (err) {
    console.error("[events API] Error:", err);
    res.status(500).json({ events: [], source: "error", note: "Internal server error" });
  }
});

export default router;
