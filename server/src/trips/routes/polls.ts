import { Router } from "express";
import { z } from "zod";
import { query, queryOne } from "../../db.js";
import type { MessageRow } from "../../db/types.js";
import { uuid } from "../../lib/ids.js";
import type { AuthedRequest } from "../../auth/middleware.js";
import { assertTripMember } from "../access.js";
import { getUser } from "../onboarding.js";
import { messageToApi, safeJSON } from "../mapper.js";
import { hub } from "../../ws/hub.js";

export const pollsRouter = Router({ mergeParams: true });

const pollCreateSchema = z.object({
  question: z.string().min(1).max(500),
  options: z.array(z.string().min(1).max(200)).min(2).max(10),
});

pollsRouter.post("/", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub);
  if (!access) return res.status(404).json({ error: "Trip not found" });

  const parsed = pollCreateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });

  const user = await getUser(req.user!.sub);
  if (!user) return res.status(401).json({ error: "User missing" });

  const id = uuid();
  const poll = {
    question: parsed.data.question,
    options: parsed.data.options.map((text) => ({ id: uuid(), text, voterIds: [] as string[] })),
  };

  await query(
    `INSERT INTO messages (id, trip_id, user_id, user_name, user_avatar, text, type, reactions_json, poll_json, attachments_json, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, 'poll', '[]', $7::jsonb, '[]', now())`,
    [id, tripId, user.id, user.name, user.avatar, parsed.data.question, JSON.stringify(poll)]
  );

  const row = await queryOne<MessageRow>("SELECT * FROM messages WHERE id = $1", [id]);
  if (!row) return res.status(500).json({ error: "Failed to create poll" });
  const payload = messageToApi(row);
  hub.broadcast(tripId, { type: "new_message", message: payload }, { exceptUser: user.id });
  res.json(payload);
});

pollsRouter.post("/:messageId/vote", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub);
  if (!access) return res.status(404).json({ error: "Trip not found" });

  const optionId = z.string().min(1).safeParse(req.body?.optionId ?? req.body?.option_id);
  if (!optionId.success) return res.status(400).json({ error: "Invalid payload" });

  const row = await queryOne<MessageRow>(
    "SELECT * FROM messages WHERE id = $1 AND trip_id = $2 AND type = 'poll' AND is_deleted = false",
    [req.params.messageId, tripId]
  );
  if (!row) return res.status(404).json({ error: "Poll not found" });

  const poll = safeJSON<{
    question: string;
    options: Array<{ id: string; text: string; voterIds: string[] }>;
  } | null>(row.poll_json, null);
  if (!poll) return res.status(400).json({ error: "Not a poll" });

  const userId = req.user!.sub;
  for (const opt of poll.options) opt.voterIds = opt.voterIds.filter((u) => u !== userId);
  const target = poll.options.find((o) => o.id === optionId.data);
  if (!target) return res.status(400).json({ error: "Invalid option" });
  target.voterIds.push(userId);

  await query("UPDATE messages SET poll_json = $1::jsonb WHERE id = $2", [
    JSON.stringify(poll),
    row.id,
  ]);
  hub.broadcast(tripId, { type: "poll_voted", messageId: row.id, poll });
  res.json({ poll });
});
