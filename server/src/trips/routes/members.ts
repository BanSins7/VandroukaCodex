import { Router, type Response } from "express";
import { z } from "zod";
import { query } from "../../db.js";
import type { AuthedRequest } from "../../auth/middleware.js";
import { assertTripMember } from "../access.js";
import { ensureMember } from "../onboarding.js";
import { onTripMembershipChanged } from "../../friends/sharedCount.js";
import { ensureFriendship } from "../../friends/service.js";
import { hub } from "../../ws/hub.js";
import { sendMail } from "../../lib/email.js";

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

async function sendTripInviteEmail(opts: {
  to: string;
  tripName: string;
  inviterName: string;
  joinUrl: string;
  alreadyMember: boolean;
}): Promise<void> {
  const { to, tripName, inviterName, joinUrl, alreadyMember } = opts;
  if (alreadyMember) {
    const subject = `Вас добавили в поездку «${tripName}» на Vandrouka`;
    const text = `Здравствуйте!\n\n${inviterName} добавил(а) вас в поездку «${tripName}» на Vandrouka.\n\nОткрыть Vandrouka: ${joinUrl}`;
    const html = `
      <div style="margin:0;padding:28px;background:#f4f7f5;font-family:Inter,Arial,sans-serif;color:#23312b">
        <div style="max-width:560px;margin:0 auto;border:1px solid #d8e2dc;border-radius:18px;background:#ffffff;overflow:hidden">
          <div style="padding:24px 28px;background:#274c3f;color:#ffffff">
            <div style="font-size:13px;letter-spacing:.08em;text-transform:uppercase;opacity:.78">Vandrouka</div>
            <h1 style="margin:10px 0 0;font-size:22px;line-height:1.2">Вас добавили в поездку</h1>
          </div>
          <div style="padding:28px">
            <p style="margin:0 0 18px;font-size:15px;line-height:1.65;color:#4c5f55">
              ${inviterName} добавил(а) вас в поездку <strong>«${tripName}»</strong> на Vandrouka.
            </p>
            <a href="${joinUrl}" style="display:inline-block;padding:12px 18px;border-radius:10px;background:#274c3f;color:#ffffff;text-decoration:none;font-weight:700">Открыть Vandrouka</a>
          </div>
        </div>
      </div>`;
    await sendMail({ to, subject, text, html });
    return;
  }

  const subject = `Приглашение в поездку «${tripName}» на Vandrouka`;
  const text = `Здравствуйте!\n\n${inviterName} приглашает вас в поездку «${tripName}» на Vandrouka.\n\nЧтобы присоединиться, перейдите по ссылке: ${joinUrl}`;
  const html = `
    <div style="margin:0;padding:28px;background:#f4f7f5;font-family:Inter,Arial,sans-serif;color:#23312b">
      <div style="max-width:560px;margin:0 auto;border:1px solid #d8e2dc;border-radius:18px;background:#ffffff;overflow:hidden">
        <div style="padding:24px 28px;background:#274c3f;color:#ffffff">
          <div style="font-size:13px;letter-spacing:.08em;text-transform:uppercase;opacity:.78">Vandrouka</div>
          <h1 style="margin:10px 0 0;font-size:24px;line-height:1.2">Приглашение в поездку</h1>
        </div>
        <div style="padding:28px">
          <p style="margin:0 0 18px;font-size:15px;line-height:1.65;color:#4c5f55">
            ${inviterName} приглашает вас в поездку <strong>«${tripName}»</strong> на Vandrouka — планировщик путешествий по Беларуси.
          </p>
          <p style="margin:0 0 20px;font-size:13px;line-height:1.55;color:#68776f">
            Нажмите кнопку ниже, чтобы зарегистрироваться и присоединиться к поездке.
          </p>
          <a href="${joinUrl}" style="display:inline-block;padding:12px 18px;border-radius:10px;background:#274c3f;color:#ffffff;text-decoration:none;font-weight:700">Присоединиться</a>
        </div>
      </div>
    </div>`;
  await sendMail({ to, subject, text, html });
}

membersRouter.post("/invite", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub);
  if (!access) return res.status(404).json({ error: "Trip not found" });

  const parsed = inviteSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });

  // Fetch trip name + inviter display name for email personalization.
  const tripNameRow = await query<{ name: string }>(
    "SELECT name FROM trips WHERE id = $1",
    [tripId]
  );
  const tripName = tripNameRow[0]?.name ?? "Поездка";
  const inviterNameRow = await query<{ name: string }>(
    "SELECT name FROM users WHERE id = $1",
    [req.user!.sub]
  );
  const inviterName = inviterNameRow[0]?.name ?? "Путешественник";
  const appUrl = process.env.FRONTEND_URL ?? "http://localhost:3000";
  const joinUrl = `${appUrl}/join?token=${encodeURIComponent(tripId)}`;

  const results: Array<{
    email: string;
    status: "member_added" | "already_member" | "pending" | "delivery_failed";
  }> = [];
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
      // Notify the existing user that they were added to the trip.
      try {
        await sendTripInviteEmail({ to: email, tripName, inviterName, joinUrl, alreadyMember: true });
      } catch (err) {
        console.warn("[invite] email to existing user failed:", err);
      }
      continue;
    }
    await query(
      `INSERT INTO trip_invites (trip_id, email, status, sent_at)
       VALUES ($1, $2, 'pending', now())
       ON CONFLICT (trip_id, email) DO UPDATE SET status = 'pending', sent_at = now()`,
      [tripId, email]
    );
    // Report success only after the configured mail transport accepts the message.
    try {
      await sendTripInviteEmail({ to: email, tripName, inviterName, joinUrl, alreadyMember: false });
      results.push({ email, status: "pending" });
    } catch (err) {
      console.warn("[invite] email to new user failed:", err);
      results.push({ email, status: "delivery_failed" });
    }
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
