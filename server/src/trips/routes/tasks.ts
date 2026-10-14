import { Router } from "express";
import { z } from "zod";
import { query, queryOne, withTransaction } from "../../db.js";
import type { TaskRow } from "../../db/types.js";
import type { AuthedRequest } from "../../auth/middleware.js";
import { assertTripMember, authorizeTrip } from "../access.js";
import { getUser } from "../onboarding.js";
import { taskToApi } from "../mapper.js";
import { hub } from "../../ws/hub.js";
import { uuid } from "../../lib/ids.js";

export const tasksRouter = Router({ mergeParams: true });

async function isTripParticipant(tripId: string, userId: string): Promise<boolean> {
  const row = await queryOne<{ ok: number }>(
    `SELECT 1 AS ok
     FROM trips t
     LEFT JOIN trip_members tm ON tm.trip_id = t.id AND tm.user_id = $2
     WHERE t.id = $1 AND (t.owner_id = $2 OR tm.user_id IS NOT NULL)`,
    [tripId, userId]
  );
  return Boolean(row);
}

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
  const authorization = await authorizeTrip(tripId, req.user!.sub, "tasks:write");
  if (!authorization.ok) return res.status(authorization.status).json({ error: authorization.error, code: authorization.code });

  const parsed = taskCreateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });

  const assigneeId = parsed.data.assigneeId ?? parsed.data.assignee_id ?? null;
  if (assigneeId && !(await isTripParticipant(tripId, assigneeId))) {
    return res.status(400).json({ error: "Assignee must be a trip participant", code: "TASK_ASSIGNEE_NOT_IN_TRIP" });
  }
  const assignee = assigneeId ? await getUser(assigneeId) : null;
  if (assigneeId && !assignee) return res.status(400).json({ error: "Assignee not found" });
  const id = uuid();

  await withTransaction(async (client) => {
    // Serialize placement so concurrent users cannot assign the same position.
    await client.query("SELECT id FROM trips WHERE id = $1 FOR UPDATE", [tripId]);
    const nextPos = await client.query<{ m: number | null }>(
      "SELECT MAX(position) AS m FROM tasks WHERE trip_id = $1",
      [tripId]
    );
    await client.query(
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
        (nextPos.rows[0]?.m ?? 0) + 1,
      ]
    );
  });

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
  const authorization = await authorizeTrip(tripId, req.user!.sub, "tasks:write");
  if (!authorization.ok) return res.status(authorization.status).json({ error: authorization.error, code: authorization.code });

  const parsed = taskPatchSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });

  const row = await queryOne<TaskRow>("SELECT * FROM tasks WHERE id = $1 AND trip_id = $2", [
    req.params.taskId,
    tripId,
  ]);
  if (!row) return res.status(404).json({ error: "Task not found" });

  const assigneeSpecified = parsed.data.assigneeId !== undefined || parsed.data.assignee_id !== undefined;
  const assigneeId = parsed.data.assigneeId !== undefined ? parsed.data.assigneeId : parsed.data.assignee_id;
  if (assigneeSpecified && assigneeId && !(await isTripParticipant(tripId, assigneeId))) {
    return res.status(400).json({ error: "Assignee must be a trip participant", code: "TASK_ASSIGNEE_NOT_IN_TRIP" });
  }
  const assignee = assigneeId ? await getUser(assigneeId) : null;
  if (assigneeSpecified && assigneeId && !assignee) return res.status(400).json({ error: "Assignee not found" });
  const completed = parsed.data.completed;

  await query(
    `UPDATE tasks SET
       title = COALESCE($1, title),
       description = COALESCE($2, description),
       assignee_id = CASE WHEN $3::boolean THEN $4 ELSE assignee_id END,
       assignee_name = CASE WHEN $3::boolean THEN $5 ELSE assignee_name END,
       completed = COALESCE($6, completed),
       completed_at = CASE WHEN $6 IS NULL THEN completed_at WHEN $6 = true THEN now() ELSE NULL END,
       completed_by = CASE WHEN $6 IS NULL THEN completed_by WHEN $6 = true THEN $7 ELSE NULL END,
       position = COALESCE($8, position),
       updated_at = now()
     WHERE id = $9`,
    [
      parsed.data.title ?? null,
      parsed.data.description ?? null,
      assigneeSpecified,
      assignee?.id ?? null,
      assignee?.name ?? null,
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
  const authorization = await authorizeTrip(tripId, req.user!.sub, "tasks:write");
  if (!authorization.ok) return res.status(authorization.status).json({ error: authorization.error, code: authorization.code });

  const row = await queryOne<{ id: string }>("SELECT id FROM tasks WHERE id = $1 AND trip_id = $2", [
    req.params.taskId,
    tripId,
  ]);
  if (!row) return res.status(404).json({ error: "Task not found" });

  await query("DELETE FROM tasks WHERE id = $1", [row.id]);
  hub.broadcast(tripId, { type: "task_deleted", taskId: row.id });
  res.status(204).end();
});
