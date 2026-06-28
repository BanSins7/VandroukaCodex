import { Router, type Response } from "express";
import { z } from "zod";
import { query } from "../../db.js";
import type { AuthedRequest } from "../../auth/middleware.js";
import { assertTripMember } from "../access.js";
import { ensureMember } from "../onboarding.js";
import { onTripMembershipChanged } from "../../friends/sharedCount.js";
import { ensureFriendship } from "../../friends/service.js";
import { hub } from "../../ws/hub.js";

export const membersRouter = Router({ mergeParams: true });

membersRouter.delete("/members/:memberId", async (req: AuthedRequest, res: Response) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub);
  if (!access) return res.status(404).json({ error: "Trip not found" });

  if (access.trip.owner_id !== req.user!.sub && req.user!.sub !== req.params.memberId) {
    return res.status(403).json({ error: "Only owner can remove others" });
  }
  if (access.trip.owner_id === req.params.memberId) {
    return res.status(400).json({ error: "Cannot remove owner" });
  }

  const memberId = req.params.memberId!;
  await query("DELETE FROM trip_members WHERE trip_id = $1 AND user_id = $2", [
    tripId,
    memberId,
  ]);
  void onTripMembershipChanged(tripId, memberId).catch((err) => {
    console.warn("[sharedCount] recompute after member remove failed:", err);
  });
  hub.broadcast(tripId, { type: "member_removed", userId: memberId });
  res.status(204).end();
});

const inviteSchema = z.object({ emails: z.array(z.string().email()).min(1) });

membersRouter.post("/invite", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub);
  if (!access) return res.status(404).json({ error: "Trip not found" });

  const parsed = inviteSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });

  const results: Array<{ email: string; status: "member_added" | "already_member" | "pending" }> = [];
  for (const rawEmail of parsed.data.emails) {
    const email = rawEmail.trim().toLowerCase();
    const existingUser = await query<{ id: string }>(
      "SELECT id FROM users WHERE lower(email) = lower($1)",
      [email]
    );
    if (existingUser[0]) {
      const userId = existingUser[0].id;
      await ensureFriendship(req.user!.sub, userId, "Added from trip invite");
      const before = await query<{ ok: number }>(
        "SELECT 1 AS ok FROM trip_members WHERE trip_id = $1 AND user_id = $2",
        [tripId, userId]
      );
      await ensureMember(tripId, userId, "member", "planning");
      await query(
        "UPDATE trips SET workspace_mode = 'group', updated_at = now() WHERE id = $1",
        [tripId]
      );
      if (!before[0]) hub.broadcast(tripId, { type: "member_joined", userId });
      results.push({ email, status: before[0] ? "already_member" : "member_added" });
      continue;
    }
    await query(
      `INSERT INTO trip_invites (trip_id, email, status, sent_at)
       VALUES ($1, $2, 'pending', now())
       ON CONFLICT (trip_id, email) DO UPDATE SET status = 'pending', sent_at = now()`,
      [tripId, email]
    );
    results.push({ email, status: "pending" });
  }
  res.json({ results });
});

membersRouter.delete("/invites/:email", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub);
  if (!access) return res.status(404).json({ error: "Trip not found" });

  await query("DELETE FROM trip_invites WHERE trip_id = $1 AND email = $2", [
    tripId,
    decodeURIComponent(req.params.email!),
  ]);
  res.status(204).end();
});
