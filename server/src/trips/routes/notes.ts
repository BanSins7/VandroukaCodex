import { Router } from "express";
import { z } from "zod";
import { query, queryOne } from "../../db.js";
import type { AuthedRequest } from "../../auth/middleware.js";
import { assertTripMember } from "../access.js";
import { touchTrip } from "../onboarding.js";
import { safeJSON } from "../mapper.js";
import { hub } from "../../ws/hub.js";
import { uuid } from "../../lib/ids.js";

export const notesRouter = Router({ mergeParams: true });

function noteToApi(row: {
  id: string;
  title: string;
  preview: string;
  intro: string;
  todo_section: string;
  places_section: string;
  todos_json: unknown;
  places_json: unknown;
  alesya_blocks_json: unknown;
  show_alesya_bubble: boolean;
  active_editor_id: string | null;
  active_editor_color: string | null;
  updated_at: string;
}) {
  return {
    id: row.id,
    title: row.title,
    preview: row.preview,
    intro: row.intro,
    todo_section: row.todo_section,
    todoSection: row.todo_section,
    places_section: row.places_section,
    placesSection: row.places_section,
    todos: safeJSON(row.todos_json, []),
    places: safeJSON(row.places_json, []),
    alesya_blocks: safeJSON(row.alesya_blocks_json, []),
    alesyaBlocks: safeJSON(row.alesya_blocks_json, []),
    show_alesya_bubble: row.show_alesya_bubble,
    showAlesyaBubble: row.show_alesya_bubble,
    active_editor: row.active_editor_id
      ? { id: row.active_editor_id, color: row.active_editor_color ?? "#4D7895" }
      : undefined,
    edited_minutes_ago: Math.max(
      0,
      Math.floor((Date.now() - new Date(row.updated_at).getTime()) / 60_000)
    ),
    editedMinutesAgo: Math.max(
      0,
      Math.floor((Date.now() - new Date(row.updated_at).getTime()) / 60_000)
    ),
  };
}

notesRouter.get("/", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub);
  if (!access) return res.status(404).json({ error: "Trip not found" });

  const rows = await query<{
    id: string;
    title: string;
    preview: string;
    intro: string;
    todo_section: string;
    places_section: string;
    todos_json: unknown;
    places_json: unknown;
    alesya_blocks_json: unknown;
    show_alesya_bubble: boolean;
    active_editor_id: string | null;
    active_editor_color: string | null;
    updated_at: string;
  }>("SELECT * FROM trip_notes WHERE trip_id = $1 ORDER BY updated_at DESC", [tripId]);
  res.json(rows.map(noteToApi));
});

const noteCreateSchema = z.object({
  title: z.string().min(1),
});

notesRouter.post("/", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub);
  if (!access) return res.status(404).json({ error: "Trip not found" });

  const parsed = noteCreateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });

  const id = uuid();
  await query(
    `INSERT INTO trip_notes (id, trip_id, title, created_by) VALUES ($1, $2, $3, $4)`,
    [id, tripId, parsed.data.title, req.user!.sub]
  );

  const row = await queryOne<{
    id: string;
    title: string;
    preview: string;
    intro: string;
    todo_section: string;
    places_section: string;
    todos_json: unknown;
    places_json: unknown;
    alesya_blocks_json: unknown;
    show_alesya_bubble: boolean;
    active_editor_id: string | null;
    active_editor_color: string | null;
    updated_at: string;
  }>("SELECT * FROM trip_notes WHERE id = $1", [id]);
  await touchTrip(tripId);
  hub.broadcast(tripId, { type: "notes_updated" });
  res.status(201).json(noteToApi(row!));
});

const notePatchSchema = z.object({
  title: z.string().optional(),
  preview: z.string().optional(),
  intro: z.string().optional(),
  todo_section: z.string().optional(),
  places_section: z.string().optional(),
  todos: z.array(z.any()).optional(),
  places: z.array(z.any()).optional(),
  alesya_blocks: z.array(z.any()).optional(),
  show_alesya_bubble: z.boolean().optional(),
});

notesRouter.patch("/:noteId", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub);
  if (!access) return res.status(404).json({ error: "Trip not found" });

  const parsed = notePatchSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });

  const d = parsed.data;
  await query(
    `UPDATE trip_notes SET
       title = COALESCE($1, title),
       preview = COALESCE($2, preview),
       intro = COALESCE($3, intro),
       todo_section = COALESCE($4, todo_section),
       places_section = COALESCE($5, places_section),
       todos_json = COALESCE($6::jsonb, todos_json),
       places_json = COALESCE($7::jsonb, places_json),
       alesya_blocks_json = COALESCE($8::jsonb, alesya_blocks_json),
       show_alesya_bubble = COALESCE($9, show_alesya_bubble),
       updated_at = now()
     WHERE id = $10 AND trip_id = $11`,
    [
      d.title ?? null,
      d.preview ?? null,
      d.intro ?? null,
      d.todo_section ?? null,
      d.places_section ?? null,
      d.todos ? JSON.stringify(d.todos) : null,
      d.places ? JSON.stringify(d.places) : null,
      d.alesya_blocks ? JSON.stringify(d.alesya_blocks) : null,
      d.show_alesya_bubble ?? null,
      req.params.noteId,
      tripId,
    ]
  );

  const row = await queryOne<{
    id: string;
    title: string;
    preview: string;
    intro: string;
    todo_section: string;
    places_section: string;
    todos_json: unknown;
    places_json: unknown;
    alesya_blocks_json: unknown;
    show_alesya_bubble: boolean;
    active_editor_id: string | null;
    active_editor_color: string | null;
    updated_at: string;
  }>("SELECT * FROM trip_notes WHERE id = $1 AND trip_id = $2", [
    req.params.noteId,
    tripId,
  ]);
  if (!row) return res.status(404).json({ error: "Note not found" });

  await touchTrip(tripId);
  hub.broadcast(tripId, { type: "notes_updated" });
  res.json(noteToApi(row));
});

notesRouter.delete("/:noteId", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub);
  if (!access) return res.status(404).json({ error: "Trip not found" });

  await query("DELETE FROM trip_notes WHERE id = $1 AND trip_id = $2", [
    req.params.noteId,
    tripId,
  ]);
  await touchTrip(tripId);
  hub.broadcast(tripId, { type: "notes_updated" });
  res.status(204).end();
});
