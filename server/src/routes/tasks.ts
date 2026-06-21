import { Router, Response } from "express";
import { body, param } from "express-validator";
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

interface TaskRow {
  id: string;
  trip_id: string;
  title: string;
  description: string;
  assignee_id: string | null;
  assignee_name: string | null;
  created_by: string;
  completed: boolean;
  completed_at: string | null;
  completed_by: string | null;
  position: number;
  created_at: string;
  updated_at: string;
}

// ── GET /trips/:tripId/tasks ─────────────────────────────────────────────────
router.get(
  "/:tripId/tasks",
  [param("tripId").isUUID()],
  validate,
  async (req: AuthRequest, res: Response) => {
    if (!(await hasAccess(req.params.tripId, req.user!.sub))) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    const tasks = await query<TaskRow>(
      `SELECT t.*, u.name AS assignee_name
       FROM trip_tasks t
       LEFT JOIN users u ON u.id = t.assignee_id
       WHERE t.trip_id = $1
       ORDER BY t.completed ASC, t.position ASC, t.created_at ASC`,
      [req.params.tripId]
    );
    res.json(tasks);
  }
);

// ── POST /trips/:tripId/tasks ────────────────────────────────────────────────
router.post(
  "/:tripId/tasks",
  [
    param("tripId").isUUID(),
    body("title").trim().isLength({ min: 1, max: 500 }),
    body("description").optional().isString().isLength({ max: 2000 }),
    body("assigneeId").optional({ nullable: true }).isUUID(),
  ],
  validate,
  async (req: AuthRequest, res: Response) => {
    if (!(await hasAccess(req.params.tripId, req.user!.sub))) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    const { title, description, assigneeId } = req.body;
    const [row] = await query<TaskRow>(
      `INSERT INTO trip_tasks (trip_id, title, description, assignee_id, created_by)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [req.params.tripId, title, description ?? "", assigneeId ?? null, req.user!.sub]
    );
    const enriched = await queryOne<TaskRow>(
      `SELECT t.*, u.name AS assignee_name
       FROM trip_tasks t LEFT JOIN users u ON u.id = t.assignee_id
       WHERE t.id = $1`,
      [row.id]
    );

    const broadcast = req.app.locals.broadcastTaskUpdate as
      | ((tripId: string, event: string, task: TaskRow) => void)
      | undefined;
    broadcast?.(req.params.tripId, "task_created", enriched!);

    res.status(201).json(enriched);
  }
);

// ── PATCH /trips/:tripId/tasks/:taskId ───────────────────────────────────────
router.patch(
  "/:tripId/tasks/:taskId",
  [
    param("tripId").isUUID(),
    param("taskId").isUUID(),
    body("title").optional().trim().isLength({ min: 1, max: 500 }),
    body("description").optional().isString().isLength({ max: 2000 }),
    body("assigneeId").optional({ nullable: true }).custom((v) => v === null || /^[0-9a-f-]{36}$/i.test(v)),
    body("completed").optional().isBoolean(),
  ],
  validate,
  async (req: AuthRequest, res: Response) => {
    if (!(await hasAccess(req.params.tripId, req.user!.sub))) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    const existing = await queryOne<TaskRow>(
      "SELECT * FROM trip_tasks WHERE id = $1 AND trip_id = $2",
      [req.params.taskId, req.params.tripId]
    );
    if (!existing) {
      res.status(404).json({ error: "Task not found" });
      return;
    }

    const fields: string[] = [];
    const values: unknown[] = [];
    let i = 1;

    if (typeof req.body.title === "string") {
      fields.push(`title = $${i++}`); values.push(req.body.title);
    }
    if (typeof req.body.description === "string") {
      fields.push(`description = $${i++}`); values.push(req.body.description);
    }
    if ("assigneeId" in req.body) {
      fields.push(`assignee_id = $${i++}`); values.push(req.body.assigneeId);
    }
    if (typeof req.body.completed === "boolean") {
      fields.push(`completed = $${i++}`); values.push(req.body.completed);
      fields.push(`completed_at = $${i++}`); values.push(req.body.completed ? new Date() : null);
      fields.push(`completed_by = $${i++}`); values.push(req.body.completed ? req.user!.sub : null);
    }

    if (fields.length === 0) {
      res.status(400).json({ error: "Nothing to update" });
      return;
    }

    values.push(req.params.taskId);
    await query(
      `UPDATE trip_tasks SET ${fields.join(", ")} WHERE id = $${i}`,
      values
    );

    const enriched = await queryOne<TaskRow>(
      `SELECT t.*, u.name AS assignee_name
       FROM trip_tasks t LEFT JOIN users u ON u.id = t.assignee_id
       WHERE t.id = $1`,
      [req.params.taskId]
    );

    const broadcast = req.app.locals.broadcastTaskUpdate as
      | ((tripId: string, event: string, task: TaskRow) => void)
      | undefined;
    broadcast?.(req.params.tripId, "task_updated", enriched!);

    res.json(enriched);
  }
);

// ── DELETE /trips/:tripId/tasks/:taskId ──────────────────────────────────────
router.delete(
  "/:tripId/tasks/:taskId",
  [param("tripId").isUUID(), param("taskId").isUUID()],
  validate,
  async (req: AuthRequest, res: Response) => {
    if (!(await hasAccess(req.params.tripId, req.user!.sub))) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    const result = await query(
      "DELETE FROM trip_tasks WHERE id = $1 AND trip_id = $2 RETURNING id",
      [req.params.taskId, req.params.tripId]
    );
    if (result.length === 0) {
      res.status(404).json({ error: "Task not found" });
      return;
    }

    const broadcast = req.app.locals.broadcastTaskDelete as
      | ((tripId: string, taskId: string) => void)
      | undefined;
    broadcast?.(req.params.tripId, req.params.taskId);

    res.status(204).end();
  }
);

export default router;
