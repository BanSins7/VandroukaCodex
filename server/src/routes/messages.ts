import { Router, Response } from "express";
import { body, param } from "express-validator";
import { v4 as uuidv4 } from "uuid";
import { query, queryOne } from "../db/pool";
import { requireAuth, AuthRequest } from "../middleware/auth";
import { validate } from "../middleware/validate";

const router = Router();
router.use(requireAuth);

async function hasAccess(tripId: string, userId: string): Promise<boolean> {
  const row = await queryOne(
    `SELECT 1 FROM trips t
     LEFT JOIN trip_members tm ON tm.trip_id = t.id AND tm.user_id = $2
     WHERE t.id = $1 AND (t.owner_id = $2 OR tm.user_id IS NOT NULL)`,
    [tripId, userId]
  );
  return !!row;
}

// ── GET /trips/:tripId/messages ───────────────────────────────────────────────
router.get(
  "/:tripId/messages",
  [param("tripId").isUUID()],
  validate,
  async (req: AuthRequest, res: Response) => {
    if (!(await hasAccess(req.params.tripId, req.user!.sub))) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    const limit = Math.min(Number(req.query.limit ?? 50), 100);
    const before = req.query.before as string | undefined;

    const messages = await query(
      `SELECT gm.id, gm.trip_id, gm.user_id, gm.text, gm.type,
              gm.reply_to, gm.reactions, gm.poll, gm.created_at,
              u.name AS user_name, u.avatar AS user_avatar
       FROM group_messages gm
       JOIN users u ON u.id = gm.user_id
       WHERE gm.trip_id = $1
         ${before ? "AND gm.created_at < $3" : ""}
       ORDER BY gm.created_at DESC
       LIMIT $2`,
      before ? [req.params.tripId, limit, before] : [req.params.tripId, limit]
    );

    res.json(messages.reverse());
  }
);

// ── POST /trips/:tripId/messages ──────────────────────────────────────────────
router.post(
  "/:tripId/messages",
  [
    param("tripId").isUUID(),
    body("text").trim().isLength({ min: 1, max: 4000 }),
  ],
  validate,
  async (req: AuthRequest, res: Response) => {
    if (!(await hasAccess(req.params.tripId, req.user!.sub))) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    const { text, replyTo, type } = req.body;
    const [msg] = await query(
      `INSERT INTO group_messages (trip_id, user_id, text, type, reply_to)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, trip_id, user_id, text, type, reply_to, reactions, created_at`,
      [req.params.tripId, req.user!.sub, text, type === "ai" ? "ai" : "user", replyTo ?? null]
    );

    const user = await queryOne<{ name: string; avatar: string | null }>(
      "SELECT name, avatar FROM users WHERE id = $1",
      [req.user!.sub]
    );

    const result = {
      ...msg,
      userName: user?.name,
      userAvatar: user?.avatar,
    };

    // Broadcast to all WS clients in this trip, excluding the sender
    // (the sender already added the message via the REST response)
    const broadcast = req.app.locals.broadcastNewMessage as ((tripId: string, msg: object, senderUserId?: string) => void) | undefined;
    broadcast?.(req.params.tripId, {
      ...result,
      user_id: result.user_id,
      user_name: result.userName,
      user_avatar: result.userAvatar,
    }, req.user!.sub);

    res.status(201).json(result);
  }
);

// ── PATCH /trips/:tripId/messages/:msgId/reactions ────────────────────────────
router.patch(
  "/:tripId/messages/:msgId/reactions",
  [param("tripId").isUUID(), param("msgId").isUUID(), body("emoji").notEmpty()],
  validate,
  async (req: AuthRequest, res: Response) => {
    if (!(await hasAccess(req.params.tripId, req.user!.sub))) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    const msg = await queryOne<{ id: string; reactions: Array<{ emoji: string; userIds: string[] }> }>(
      "SELECT id, reactions FROM group_messages WHERE id = $1 AND trip_id = $2",
      [req.params.msgId, req.params.tripId]
    );
    if (!msg) {
      res.status(404).json({ error: "Message not found" });
      return;
    }

    const { emoji } = req.body;
    const userId = req.user!.sub;
    let reactions = msg.reactions ?? [];

    const existing = reactions.find((r) => r.emoji === emoji);
    if (existing) {
      if (existing.userIds.includes(userId)) {
        existing.userIds = existing.userIds.filter((id) => id !== userId);
        if (existing.userIds.length === 0) {
          reactions = reactions.filter((r) => r.emoji !== emoji);
        }
      } else {
        existing.userIds.push(userId);
      }
    } else {
      reactions.push({ emoji, userIds: [userId] });
    }

    const [updated] = await query(
      "UPDATE group_messages SET reactions = $1 WHERE id = $2 RETURNING *",
      [JSON.stringify(reactions), msg.id]
    );

    // Broadcast реакций всем участникам поездки
    const broadcastReact = req.app.locals.broadcastReactionUpdate as
      | ((tripId: string, messageId: string, reactions: Array<{ emoji: string; userIds: string[] }>) => void)
      | undefined;
    broadcastReact?.(req.params.tripId, msg.id, reactions);

    res.json(updated);
  }
);

// ── POST /trips/:tripId/polls — создать опрос-сообщение ──────────────────────
router.post(
  "/:tripId/polls",
  [
    param("tripId").isUUID(),
    body("question").trim().isLength({ min: 1, max: 200 }),
    body("options").isArray({ min: 2, max: 6 }),
    body("options.*").trim().isLength({ min: 1, max: 80 }),
  ],
  validate,
  async (req: AuthRequest, res: Response) => {
    if (!(await hasAccess(req.params.tripId, req.user!.sub))) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    const { question, options } = req.body as { question: string; options: string[] };
    const poll = {
      question,
      options: options.map((text) => ({ id: uuidv4(), text, voterIds: [] as string[] })),
    };

    const [msg] = await query(
      `INSERT INTO group_messages (trip_id, user_id, text, type, poll)
       VALUES ($1, $2, $3, 'poll', $4)
       RETURNING id, trip_id, user_id, text, type, reply_to, reactions, poll, created_at`,
      [req.params.tripId, req.user!.sub, question, JSON.stringify(poll)]
    );

    const user = await queryOne<{ name: string; avatar: string | null }>(
      "SELECT name, avatar FROM users WHERE id = $1",
      [req.user!.sub]
    );

    const result = { ...msg, userName: user?.name, userAvatar: user?.avatar };

    const broadcast = req.app.locals.broadcastNewMessage as
      | ((tripId: string, msg: object, senderUserId?: string) => void)
      | undefined;
    broadcast?.(req.params.tripId, {
      ...result,
      user_id: result.user_id,
      user_name: result.userName,
      user_avatar: result.userAvatar,
    }, req.user!.sub);

    res.status(201).json(result);
  }
);

// ── POST /trips/:tripId/polls/:msgId/vote — проголосовать ────────────────────
router.post(
  "/:tripId/polls/:msgId/vote",
  [
    param("tripId").isUUID(),
    param("msgId").isUUID(),
    body("optionId").isUUID(),
  ],
  validate,
  async (req: AuthRequest, res: Response) => {
    if (!(await hasAccess(req.params.tripId, req.user!.sub))) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    const msg = await queryOne<{
      id: string;
      poll: { question: string; options: Array<{ id: string; text: string; voterIds: string[] }> } | null;
    }>(
      `SELECT id, poll FROM group_messages
       WHERE id = $1 AND trip_id = $2 AND type = 'poll'`,
      [req.params.msgId, req.params.tripId]
    );
    if (!msg || !msg.poll) {
      res.status(404).json({ error: "Poll not found" });
      return;
    }

    const userId = req.user!.sub;
    const { optionId } = req.body as { optionId: string };
    const poll = msg.poll;

    // Один голос на пользователя — снимаем со всех вариантов, ставим в выбранный.
    // Повторный голос за тот же вариант = отмена голоса.
    let toggled = false;
    for (const opt of poll.options) {
      if (opt.id === optionId && opt.voterIds.includes(userId)) {
        toggled = true;
        break;
      }
    }
    for (const opt of poll.options) {
      opt.voterIds = opt.voterIds.filter((id) => id !== userId);
    }
    if (!toggled) {
      const chosen = poll.options.find((o) => o.id === optionId);
      if (!chosen) {
        res.status(400).json({ error: "Option not found" });
        return;
      }
      chosen.voterIds.push(userId);
    }

    await query("UPDATE group_messages SET poll = $1 WHERE id = $2", [
      JSON.stringify(poll),
      msg.id,
    ]);

    const broadcastVote = req.app.locals.broadcastPollVote as
      | ((
          tripId: string,
          messageId: string,
          poll: { question: string; options: Array<{ id: string; text: string; voterIds: string[] }> }
        ) => void)
      | undefined;
    broadcastVote?.(req.params.tripId, msg.id, poll);

    res.json({ poll });
  }
);

export default router;
