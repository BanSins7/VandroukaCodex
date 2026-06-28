import { Router, type Request, type Response, type NextFunction } from "express";
import { z } from "zod";
import { queryOne } from "../db.js";
import { insertAiMessage, validateAttachments } from "../trips/routes/chat.js";

export const internalRouter = Router();

function requireServiceAuth(req: Request, res: Response, next: NextFunction) {
  const token = req.header("x-service-token");
  const expected = process.env.SERVICE_TOKEN;
  if (!expected || token !== expected) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  next();
}

internalRouter.use(requireServiceAuth);

const aiMessageSchema = z.object({
  text: z.string().min(1).max(8000),
  attachments: z.array(z.unknown()).optional(),
});

internalRouter.post("/trips/:tripId/messages/ai", async (req, res) => {
  const tripId = req.params.tripId!;
  const exists = await queryOne<{ id: string }>("SELECT id FROM trips WHERE id = $1", [tripId]);
  if (!exists) return res.status(404).json({ error: "Trip not found" });

  const parsed = aiMessageSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });

  const attachments = validateAttachments(parsed.data.attachments ?? []);
  const payload = await insertAiMessage(tripId, parsed.data.text, attachments);
  res.json(payload);
});
