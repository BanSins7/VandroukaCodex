import { Router } from "express";
import { z } from "zod";
import { query, queryOne } from "../../db.js";
import type { TaskRow } from "../../db/types.js";
import type { AuthedRequest } from "../../auth/middleware.js";
import { assertTripMember } from "../access.js";
import { getUser } from "../onboarding.js";
import { taskToApi } from "../mapper.js";
import { hub } from "../../ws/hub.js";
import { uuid } from "../../lib/ids.js";

export const tasksRouter = Router({ mergeParams: true });

tasksRouter.get("/", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub);
  if (!access) return res.status(404).json({ error: "Trip not found" });

  const rows = await query<TaskRow>(
    "SELECT * FROM tasks WHERE trip_id = $1 ORDER BY position ASC, created_at ASC",
    [tripId]
  );
  res.json(rows.map(taskToApi));
});

const taskCreateSchema = z.object({
  title: z.string().min(1),
  description: z.string().optional(),
  assigneeId: z.string().optional().nullable(),
  assignee_id: z.string().optional().nullable(),
});

tasksRouter.post("/", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub);
  if (!access) return res.status(404).json({ error: "Trip not found" });

  const parsed = taskCreateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });

  const assigneeId = parsed.data.assigneeId ?? parsed.data.assignee_id ?? null;
  const assignee = assigneeId ? await getUser(assigneeId) : null;
  const id = uuid();

  const nextPos = await queryOne<{ m: number | null }>(
    "SELECT MAX(position) AS m FROM tasks WHERE trip_id = $1",
    [tripId]
  );

  await query(
    `INSERT INTO tasks (id, trip_id, title, description, assignee_id, assignee_name, created_by, completed, position, created_at, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,false,$8,now(),now())`,
    [
      id,
      tripId,
      parsed.data.title,
      parsed.data.description ?? "",
      assignee?.id ?? null,
      assignee?.name ?? null,
      req.user!.sub,
      (nextPos?.m ?? 0) + 1,
    ]
  );

  const row = await queryOne<TaskRow>("SELECT * FROM tasks WHERE id = $1", [id]);
  const payload = taskToApi(row!);
  hub.broadcast(tripId, { type: "task_created", task: payload });
  res.json(payload);
});

const taskPatchSchema = z.object({
  title: z.string().optional(),
  description: z.string().optional(),
  assigneeId: z.string().optional().nullable(),
  assignee_id: z.string().optional().nullable(),
  completed: z.boolean().optional(),
  position: z.number().optional(),
});

tasksRouter.patch("/:taskId", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub);
  if (!access) return res.status(404).json({ error: "Trip not found" });

  const parsed = taskPatchSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });

  const row = await queryOne<TaskRow>("SELECT * FROM tasks WHERE id = $1 AND trip_id = $2", [
    req.params.taskId,
    tripId,
  ]);
  if (!row) return res.status(404).json({ error: "Task not found" });

  const assigneeId = parsed.data.assigneeId ?? parsed.data.assignee_id;
  const assignee = assigneeId ? await getUser(assigneeId) : null;
  const completed = parsed.data.completed;

  await query(
    `UPDATE tasks SET
       title = COALESCE($1, title),
       description = COALESCE($2, description),
       assignee_id = COALESCE($3, assignee_id),
       assignee_name = COALESCE($4, assignee_name),
       completed = COALESCE($5, completed),
       completed_at = CASE WHEN $5 IS NULL THEN completed_at WHEN $5 = true THEN now() ELSE NULL END,
       completed_by = CASE WHEN $5 IS NULL THEN completed_by WHEN $5 = true THEN $6 ELSE NULL END,
       position = COALESCE($7, position),
       updated_at = now()
     WHERE id = $8`,
    [
      parsed.data.title ?? null,
      parsed.data.description ?? null,
      assignee?.id ?? row.assignee_id,
      assignee?.name ?? row.assignee_name,
      completed === undefined ? null : completed,
      req.user!.sub,
      parsed.data.position ?? null,
      row.id,
    ]
  );

  const updated = await queryOne<TaskRow>("SELECT * FROM tasks WHERE id = $1", [row.id]);
  const payload = taskToApi(updated!);
  hub.broadcast(tripId, { type: "task_updated", task: payload });
  res.json(payload);
});

tasksRouter.delete("/:taskId", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub);
  if (!access) return res.status(404).json({ error: "Trip not found" });

  const row = await queryOne<{ id: string }>("SELECT id FROM tasks WHERE id = $1 AND trip_id = $2", [
    req.params.taskId,
    tripId,
  ]);
  if (!row) return res.status(404).json({ error: "Task not found" });

  await query("DELETE FROM tasks WHERE id = $1", [row.id]);
  hub.broadcast(tripId, { type: "task_deleted", taskId: row.id });
  res.status(204).end();
});
