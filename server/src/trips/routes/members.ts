import { Router, type Response } from "express";
import { z } from "zod";
import { query, withTransaction } from "../../db.js";
import type { MessageRow } from "../../db/types.js";
import type { AuthedRequest } from "../../auth/middleware.js";
import { authorizeTrip } from "../access.js";
import { onTripMembershipChanged } from "../../friends/sharedCount.js";
import { hub } from "../../ws/hub.js";
import { uuid } from "../../lib/ids.js";
import { messageToApi } from "../mapper.js";
import { sendMail } from "../../lib/email.js";
import { actionEmailHtml, tripInviteEmailCopy, normalizePublicMessageLocale } from "../../lib/publicMessageCopy.js";
import {
  GroupServiceError,
  auditGroupMutation,
  createGroupInvites,
  currentGroupCapacity,
  listGroupInvites,
  resendGroupInvite,
  revokeGroupInvite,
  setGroupStatus,
  type CreatedInvite,
} from "../groupService.js";

export const membersRouter = Router({ mergeParams: true });

function groupError(res: Response, error: unknown) {
  if (error instanceof GroupServiceError) {
    return res.status(error.status).json({ error: error.message, code: error.code });
  }
  console.error("[groups] operation failed", error);
  return res.status(500).json({ error: "Group operation failed", code: "GROUP_OPERATION_FAILED" });
}



function joinUrl(token: string): string {
  const appUrl = (process.env.PUBLIC_APP_URL ?? process.env.FRONTEND_URL ?? "http://localhost:3000").replace(/\/$/, "");
  return `${appUrl}/join?token=${encodeURIComponent(token)}`;
}

async function inviterName(userId: string): Promise<string> {
  const users = await query<{ name: string }>("SELECT name FROM users WHERE id = $1", [userId]);
  return users[0]?.name ?? "Путешественник";
}

function tripInviteCopy(language: string | null | undefined, inviter: string, tripName: string) {
  switch ((language || "ru").split("-")[0]) {
    case "be":
      return { title: "Запрашэнне ў паездку", message: `${inviter} запрашае вас у паездку «${tripName}».` };
    case "en":
      return { title: "Trip invitation", message: `${inviter} invited you to “${tripName}”.` };
    case "zh":
      return { title: "旅行邀请", message: `${inviter} 邀请你参加“${tripName}”。` };
    default:
      return { title: "Приглашение в поездку", message: `${inviter} приглашает вас в поездку «${tripName}».` };
  }
}

async function upsertTripInviteNotification(input: {
  invite: CreatedInvite;
  tripId: string;
  tripName: string;
  inviterName: string;
}) {
  if (!input.invite.email || !input.invite.token || input.invite.status !== "pending") return;
  const recipients = await query<{ id: string; language: string | null }>(
    `SELECT id::text, profile_json ->> 'language' AS language
     FROM users
     WHERE lower(email) = lower($1)
     LIMIT 1`,
    [input.invite.email],
  );
  const recipient = recipients[0];
  if (!recipient) return;
  const copy = tripInviteCopy(recipient.language, input.inviterName, input.tripName);
  await query(
    `INSERT INTO user_notifications (id, user_id, trip_id, type, title, message, action_url)
     VALUES ($1, $2, $3, 'group', $4, $5, $6)
     ON CONFLICT (id) DO UPDATE
       SET title = EXCLUDED.title,
           message = EXCLUDED.message,
           action_url = EXCLUDED.action_url,
           trip_id = EXCLUDED.trip_id,
           read_at = NULL,
           created_at = now()`,
    [
      `trip-invite:${input.invite.id}`,
      recipient.id,
      input.tripId,
      copy.title,
      copy.message,
      `/join?token=${encodeURIComponent(input.invite.token)}`,
    ],
  );
}

async function sendTripInviteEmail(opts: {
  to: string;
  tripName: string;
  inviterName: string;
  url: string;
  language?: string | null;
}): Promise<void> {
  const copy = tripInviteEmailCopy(normalizePublicMessageLocale(opts.language), opts.inviterName, opts.tripName, opts.url);
  const delivered = await sendMail({
    to: opts.to, subject: copy.subject, text: copy.text,
    html: actionEmailHtml(copy.subject, copy.intro, copy.action, opts.url),
  });
  if (!delivered) throw new Error("Invite email delivery failed");
}

async function deliverInvites(
  tripId: string,
  tripName: string,
  actorId: string,
  invites: CreatedInvite[],
  requestLanguage?: string | null
): Promise<Array<Record<string, unknown>>> {
  const sender = await inviterName(actorId);
  return Promise.all(invites.map(async (invite) => {
    if (invite.status === "already_member") {
      return { id: invite.id, email: invite.email, status: invite.status };
    }
    const url = joinUrl(invite.token!);
    try {
      await upsertTripInviteNotification({ invite, tripId, tripName, inviterName: sender });
    } catch (error) {
      console.warn("[invite] in-app notification failed", error);
    }
    if (!invite.email) {
      return { id: invite.id, email: null, status: "pending", url, expiresAt: invite.expiresAt };
    }
    try {
      // For registered recipients, respect their saved language; for unregistered
      // invitees use the language selected by the sender when the email was sent.
      const recipients = await query<{ language: string | null }>(
        `SELECT profile_json ->> 'language' AS language FROM users WHERE lower(email) = lower($1) LIMIT 1`,
        [invite.email],
      );
      await sendTripInviteEmail({ to: invite.email, tripName, inviterName: sender, url,
        language: recipients[0]?.language || requestLanguage });
      return { id: invite.id, email: invite.email, status: "pending", url, expiresAt: invite.expiresAt };
    } catch (error) {
      console.warn("[invite] delivery failed", error);
      return { id: invite.id, email: invite.email, status: "delivery_failed", url, expiresAt: invite.expiresAt };
    }
  }));
}

const inviteSchema = z.object({
  emails: z.array(z.string().trim().email()).min(1).max(8),
});

async function createAddressedInvites(req: AuthedRequest, res: Response) {
  const tripId = req.params.tripId!;
  const access = await authorizeTrip(tripId, req.user!.sub, "group:manage");
  if (!access.ok) return res.status(access.status).json({ error: access.error, code: access.code });
  const parsed = inviteSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload", code: "INVALID_PAYLOAD" });
  try {
    const created = await createGroupInvites(tripId, req.user!.sub, parsed.data.emails);
    const results = await deliverInvites(tripId, created.tripName, req.user!.sub, created.invites, req.get("accept-language"));
    hub.broadcast(tripId, { type: "group_invites_updated" });
    return res.status(201).json({ results });
  } catch (error) {
    return groupError(res, error);
  }
}

membersRouter.post("/invite", createAddressedInvites);
membersRouter.post("/invites", createAddressedInvites);

membersRouter.post("/invite-link", async (req: AuthedRequest, res: Response) => {
  const tripId = req.params.tripId!;
  const access = await authorizeTrip(tripId, req.user!.sub, "group:manage");
  if (!access.ok) return res.status(access.status).json({ error: access.error, code: access.code });
  try {
    const created = await createGroupInvites(tripId, req.user!.sub, [null]);
    const invite = created.invites[0]!;
    hub.broadcast(tripId, { type: "group_invites_updated" });
    return res.status(201).json({
      id: invite.id,
      status: invite.status,
      url: joinUrl(invite.token!),
      expiresAt: invite.expiresAt,
    });
  } catch (error) {
    return groupError(res, error);
  }
});

membersRouter.get("/invites", async (req: AuthedRequest, res: Response) => {
  const tripId = req.params.tripId!;
  const access = await authorizeTrip(tripId, req.user!.sub, "group:manage");
  if (!access.ok) return res.status(access.status).json({ error: access.error, code: access.code });
  const [items, capacity] = await Promise.all([
    listGroupInvites(tripId),
    currentGroupCapacity(tripId),
  ]);
  return res.json({ items, capacity });
});

membersRouter.post("/invites/:inviteId/revoke", async (req: AuthedRequest, res: Response) => {
  const tripId = req.params.tripId!;
  const access = await authorizeTrip(tripId, req.user!.sub, "group:manage");
  if (!access.ok) return res.status(access.status).json({ error: access.error, code: access.code });
  try {
    await revokeGroupInvite(tripId, req.params.inviteId!, req.user!.sub);
    hub.broadcast(tripId, { type: "group_invites_updated" });
    return res.status(204).end();
  } catch (error) {
    return groupError(res, error);
  }
});

membersRouter.post("/invites/:inviteId/resend", async (req: AuthedRequest, res: Response) => {
  const tripId = req.params.tripId!;
  const access = await authorizeTrip(tripId, req.user!.sub, "group:manage");
  if (!access.ok) return res.status(access.status).json({ error: access.error, code: access.code });
  try {
    const invite = await resendGroupInvite(tripId, req.params.inviteId!, req.user!.sub);
    const delivered = await deliverInvites(tripId, access.access.trip.name, req.user!.sub, [invite], req.get("accept-language"));
    hub.broadcast(tripId, { type: "group_invites_updated" });
    return res.json(delivered[0]);
  } catch (error) {
    return groupError(res, error);
  }
});

// Compatibility route: preserve the URL but revoke instead of deleting history.
membersRouter.delete("/invites/:email", async (req: AuthedRequest, res: Response) => {
  const tripId = req.params.tripId!;
  const access = await authorizeTrip(tripId, req.user!.sub, "group:manage");
  if (!access.ok) return res.status(access.status).json({ error: access.error, code: access.code });
  const email = decodeURIComponent(req.params.email!).trim().toLowerCase();
  const invite = await query<{ id: string }>(
    `SELECT id FROM trip_group_invites
     WHERE trip_id = $1 AND lower(email) = $2 AND status = 'pending'
     ORDER BY created_at DESC LIMIT 1`,
    [tripId, email]
  );
  if (!invite[0]) return res.status(404).json({ error: "Invite not found", code: "INVITE_NOT_FOUND" });
  try {
    await revokeGroupInvite(tripId, invite[0].id, req.user!.sub);
    hub.broadcast(tripId, { type: "group_invites_updated" });
    return res.status(204).end();
  } catch (error) {
    return groupError(res, error);
  }
});

type MembershipRemovalResult = {
  removed: boolean;
  systemMessage: MessageRow | null;
};

async function removeMembership(
  tripId: string,
  actorId: string,
  memberId: string,
  eventType: "member.removed" | "member.left"
): Promise<MembershipRemovalResult> {
  return withTransaction(async (client) => {
    const member = await client.query<{ name: string; avatar: string | null }>(
      "SELECT name, avatar FROM users WHERE id = $1 LIMIT 1",
      [memberId]
    );

    const deleted = await client.query<{ user_id: string }>(
      `DELETE FROM trip_members tm
       USING trips t
       WHERE tm.trip_id = $1 AND tm.user_id = $2
         AND t.id = tm.trip_id AND t.owner_id <> tm.user_id
       RETURNING tm.user_id`,
      [tripId, memberId]
    );
    if (!deleted.rows[0]) return { removed: false, systemMessage: null };

    await auditGroupMutation(client, {
      tripId,
      actorUserId: actorId,
      eventType,
      targetRef: memberId,
    });

    const actorName = member.rows[0]?.name?.trim() || "Участник";
    const event = eventType === "member.left" ? "member-left" : "member-removed";
    const fallbackText = eventType === "member.left"
      ? `${actorName} вышел(а) из поездки.`
      : `${actorName} больше не участвует в поездке.`;
    const messageId = uuid();
    const inserted = await client.query<MessageRow>(
      `INSERT INTO messages (
         id, trip_id, user_id, user_name, user_avatar, text, type, author_role,
         reactions_json, attachments_json, created_at
       ) VALUES ($1, $2, $3, 'System', $4, $5, 'system', 'system', '[]'::jsonb, $6::jsonb, now())
       RETURNING *`,
      [
        messageId,
        tripId,
        memberId,
        member.rows[0]?.avatar ?? null,
        fallbackText,
        JSON.stringify([{ type: "system-event", event, actorName }]),
      ]
    );

    await client.query("UPDATE trips SET updated_at = now() WHERE id = $1", [tripId]);
    return { removed: true, systemMessage: inserted.rows[0] ?? null };
  });
}

function broadcastMembershipSystemMessage(tripId: string, message: MessageRow | null): void {
  if (!message) return;
  hub.broadcast(tripId, { type: "new_message", message: messageToApi(message) });
}

membersRouter.delete("/members/:memberId", async (req: AuthedRequest, res: Response) => {
  const tripId = req.params.tripId!;
  const memberId = req.params.memberId!;
  const selfLeave = memberId === req.user!.sub;
  const access = await authorizeTrip(tripId, req.user!.sub, selfLeave ? "group:leave" : "group:manage");
  if (!access.ok) return res.status(access.status).json({ error: access.error, code: access.code });
  const removal = await removeMembership(
    tripId,
    req.user!.sub,
    memberId,
    selfLeave ? "member.left" : "member.removed"
  );
  if (!removal.removed) return res.status(400).json({ error: "Organizer cannot leave", code: "ORGANIZER_CANNOT_LEAVE" });
  void onTripMembershipChanged(tripId, memberId).catch((error) => console.warn("[sharedCount] recompute failed", error));
  broadcastMembershipSystemMessage(tripId, removal.systemMessage);
  hub.broadcast(tripId, { type: selfLeave ? "member_left" : "member_removed", userId: memberId });
  hub.disconnectUser(tripId, memberId, selfLeave ? "You left the trip" : "Trip membership removed");
  return res.status(204).end();
});

membersRouter.post("/leave", async (req: AuthedRequest, res: Response) => {
  const tripId = req.params.tripId!;
  const access = await authorizeTrip(tripId, req.user!.sub, "group:leave");
  if (!access.ok) return res.status(access.status).json({ error: access.error, code: access.code });
  const removal = await removeMembership(tripId, req.user!.sub, req.user!.sub, "member.left");
  if (!removal.removed) return res.status(400).json({ error: "Organizer cannot leave", code: "ORGANIZER_CANNOT_LEAVE" });
  void onTripMembershipChanged(tripId, req.user!.sub).catch((error) => console.warn("[sharedCount] recompute failed", error));
  broadcastMembershipSystemMessage(tripId, removal.systemMessage);
  hub.broadcast(tripId, { type: "member_left", userId: req.user!.sub });
  hub.disconnectUser(tripId, req.user!.sub, "You left the trip");
  return res.status(204).end();
});

const groupStatusSchema = z.object({ status: z.enum(["active", "closed", "archived"]) });

membersRouter.post("/group/status", async (req: AuthedRequest, res: Response) => {
  const tripId = req.params.tripId!;
  const parsed = groupStatusSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload", code: "INVALID_PAYLOAD" });
  const capability = parsed.data.status === "active" ? "group:restore" : "group:manage";
  const access = await authorizeTrip(tripId, req.user!.sub, capability);
  if (!access.ok) return res.status(access.status).json({ error: access.error, code: access.code });
  try {
    const status = await setGroupStatus(tripId, req.user!.sub, parsed.data.status);
    hub.broadcast(tripId, { type: "group_status_changed", status });
    return res.json({ status });
  } catch (error) {
    return groupError(res, error);
  }
});
