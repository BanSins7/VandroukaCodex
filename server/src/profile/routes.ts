import { Router } from "express";
import { z } from "zod";
import { query, queryOne, withTransaction } from "../db.js";
import { requireAuth, type AuthedRequest } from "../auth/middleware.js";
import {
  DEFAULT_BILLING,
  DEFAULT_NOTIFICATIONS,
  DEFAULT_PRIVACY,
  DEFAULT_PROFILE_FIELDS,
  DEFAULT_SECURITY,
  mergeProfileSection,
} from "./defaults.js";
import { hasRequiredProfileFields, isProfileSetupComplete } from "./completion.js";
import type { ProfileRow } from "./types.js";

export const profileRouter = Router();
profileRouter.use(requireAuth);

function mapNotificationPreferences(stored: Record<string, unknown> | null | undefined) {
  const merged: Record<string, unknown> = {
    ...DEFAULT_NOTIFICATIONS,
    ...(stored ?? {}),
  };

  const enabled = (key: keyof typeof DEFAULT_NOTIFICATIONS) =>
    typeof merged[key] === "boolean" ? merged[key] : DEFAULT_NOTIFICATIONS[key];

  return {
    email: enabled("email"),
    push: enabled("push"),
    tripReminders: enabled("tripReminders"),
    friendInvites: enabled("friendInvites"),
    alesyaSuggestions: enabled("alesyaSuggestions"),
  };
}

function mapProfile(row: ProfileRow) {
  const storedProfile = row.profile_json ?? {};
  const security = mergeProfileSection(DEFAULT_SECURITY, row.security_json);

  const mergedProfile = mergeProfileSection(DEFAULT_PROFILE_FIELDS, storedProfile);

  return {
    profile: {
      ...mergedProfile,
      // Canonical identity fields live in users.*. Keep stale values that may
      // remain in legacy profile_json from overriding a newly uploaded avatar
      // or updated account identity.
      name: row.name,
      email: row.email,
      avatar: row.avatar ?? "",
    },
    notifications: mapNotificationPreferences(row.notifications_json),
    privacy: mergeProfileSection(DEFAULT_PRIVACY, row.privacy_json),
    billing: mergeProfileSection(DEFAULT_BILLING, row.billing_json),
    security: {
      ...security,
      emailVerified: row.is_verified,
    },
    supportTickets: Array.isArray(row.support_tickets_json) ? row.support_tickets_json : [],
    deletedAt: row.deleted_at,
    profileComplete: isProfileSetupComplete(row),
    onboardingStep: row.onboarding_step ?? 0,
  };
}

async function getProfile(userId: string) {
  return queryOne<ProfileRow>(
    `SELECT id, email, name, avatar, is_verified, profile_complete, onboarding_step,
            profile_json, notifications_json, privacy_json,
            billing_json, security_json, support_tickets_json, deleted_at
     FROM users WHERE id = $1`,
    [userId]
  );
}

profileRouter.get("/", async (req: AuthedRequest, res) => {
  const row = await getProfile(req.user!.sub);
  if (!row) return res.status(404).json({ error: "User not found" });
  res.json(mapProfile(row));
});

profileRouter.get("/export", async (req: AuthedRequest, res) => {
  const row = await getProfile(req.user!.sub);
  if (!row) return res.status(404).json({ error: "User not found" });
  const payload = mapProfile(row);
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Content-Disposition", 'attachment; filename="vandrouka-profile.json"');
  res.send(
    JSON.stringify(
      {
        profile: payload.profile,
        billing: payload.billing,
        notifications: payload.notifications,
        privacy: payload.privacy,
        supportTickets: payload.supportTickets,
        exportedAt: new Date().toISOString(),
      },
      null,
      2
    )
  );
});

const profilePatchSchema = z.object({
  profile: z.record(z.unknown()).optional(),
  notifications: z.record(z.unknown()).optional(),
  privacy: z.record(z.unknown()).optional(),
  billing: z.record(z.unknown()).optional(),
  security: z.record(z.unknown()).optional(),
  supportTickets: z.array(z.unknown()).optional(),
  deletedAt: z.string().nullable().optional(),
});

profileRouter.patch("/", async (req: AuthedRequest, res) => {
  if (req.body && typeof req.body === "object" && "billing" in req.body) {
    return res.status(403).json({ error: "Billing state is read-only and managed by the payment service", code: "BILLING_READ_ONLY" });
  }
  const parsed = profilePatchSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });
  const d = parsed.data;

  const nextName =
    typeof d.profile?.name === "string" && d.profile.name.trim() ? d.profile.name.trim() : null;
  const emailSpecified = Boolean(d.profile && Object.prototype.hasOwnProperty.call(d.profile, "email"));
  let nextEmail: string | null = null;
  if (emailSpecified) {
    const parsedEmail = z.string().trim().email().safeParse(d.profile?.email);
    if (!parsedEmail.success) {
      return res.status(400).json({ error: "Введите корректный email", code: "INVALID_EMAIL" });
    }
    nextEmail = parsedEmail.data.toLowerCase();
  }
  const nextAvatar = typeof d.profile?.avatar === "string" ? d.profile.avatar : null;

  const currentIdentity = await queryOne<{ email: string }>(
    "SELECT email FROM users WHERE id = $1",
    [req.user!.sub]
  );
  if (!currentIdentity) return res.status(404).json({ error: "User not found" });
  const emailChanged = nextEmail !== null && nextEmail.toLowerCase() !== currentIdentity.email.toLowerCase();

  if (nextEmail) {
    const conflict = await queryOne<{ id: string }>(
      "SELECT id FROM users WHERE lower(email) = lower($1) AND id <> $2",
      [nextEmail, req.user!.sub]
    );
    if (conflict) return res.status(409).json({ error: "Email already in use" });
  }

  const profilePatch = { ...(d.profile ?? {}) };
  delete profilePatch.name;
  delete profilePatch.email;
  delete profilePatch.avatar;

  await withTransaction(async (client) => {
    await client.query(
      `UPDATE users SET
         name = COALESCE($1, name),
         email = CASE WHEN $2::boolean THEN $3 ELSE email END,
         avatar = COALESCE($4, avatar),
         profile_json = profile_json || $5::jsonb,
         notifications_json = notifications_json || $6::jsonb,
         privacy_json = privacy_json || $7::jsonb,
         billing_json = billing_json || $8::jsonb,
         security_json = security_json || $9::jsonb,
         support_tickets_json = CASE WHEN $10::jsonb IS NULL THEN support_tickets_json ELSE $10::jsonb END,
         deleted_at = CASE WHEN $11::timestamptz IS NULL AND $12::boolean THEN NULL WHEN $11::timestamptz IS NULL THEN deleted_at ELSE $11::timestamptz END,
         is_verified = CASE WHEN $13::boolean THEN false ELSE is_verified END,
         email_verification_token = CASE WHEN $13::boolean THEN NULL ELSE email_verification_token END,
         email_verification_code_hash = CASE WHEN $13::boolean THEN NULL ELSE email_verification_code_hash END,
         email_verification_expires = CASE WHEN $13::boolean THEN NULL ELSE email_verification_expires END,
         email_verification_sent_at = CASE WHEN $13::boolean THEN NULL ELSE email_verification_sent_at END,
         updated_at = now()
       WHERE id = $14`,
      [
        nextName,
        emailSpecified,
        nextEmail,
        nextAvatar,
        JSON.stringify(profilePatch),
        JSON.stringify(d.notifications ?? {}),
        JSON.stringify(d.privacy ?? {}),
        JSON.stringify(d.billing ?? {}),
        JSON.stringify(d.security ?? {}),
        d.supportTickets ? JSON.stringify(d.supportTickets) : null,
        d.deletedAt ? d.deletedAt : null,
        d.deletedAt === null,
        emailChanged,
        req.user!.sub,
      ]
    );
    if (emailChanged) {
      await client.query("DELETE FROM email_verification_challenges WHERE user_id = $1", [req.user!.sub]);
    }
  });

  const row = await getProfile(req.user!.sub);
  if (!row) return res.status(404).json({ error: "User not found" });
  res.json(mapProfile(row));
});

profileRouter.post("/reset", async (req: AuthedRequest, res) => {
  const row = await getProfile(req.user!.sub);
  if (!row) return res.status(404).json({ error: "User not found" });

  await query(
    `UPDATE users SET
       profile_json = $1::jsonb,
       notifications_json = $2::jsonb,
       privacy_json = $3::jsonb,
       billing_json = $4::jsonb,
       security_json = $5::jsonb,
       support_tickets_json = '[]'::jsonb,
       deleted_at = NULL,
       updated_at = now()
     WHERE id = $6`,
    [
      JSON.stringify({
        ...DEFAULT_PROFILE_FIELDS,
        name: row.name,
        email: row.email,
        avatar: row.avatar ?? "",
      }),
      JSON.stringify(DEFAULT_NOTIFICATIONS),
      JSON.stringify(DEFAULT_PRIVACY),
      JSON.stringify(DEFAULT_BILLING),
      JSON.stringify(DEFAULT_SECURITY),
      req.user!.sub,
    ]
  );

  const updated = await getProfile(req.user!.sub);
  if (!updated) return res.status(404).json({ error: "User not found" });
  res.json(mapProfile(updated));
});

const onboardingSchema = z.object({
  step: z.number().int().min(0).max(4),
});

profileRouter.patch("/onboarding", async (req: AuthedRequest, res) => {
  const parsed = onboardingSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });

  await query("UPDATE users SET onboarding_step = $1, updated_at = now() WHERE id = $2", [
    parsed.data.step,
    req.user!.sub,
  ]);

  const row = await getProfile(req.user!.sub);
  if (!row) return res.status(404).json({ error: "User not found" });
  res.json(mapProfile(row));
});

profileRouter.post("/complete", async (req: AuthedRequest, res) => {
  const row = await getProfile(req.user!.sub);
  if (!row) return res.status(404).json({ error: "User not found" });
  if (!hasRequiredProfileFields(row)) {
    return res.status(400).json({ error: "Profile is incomplete" });
  }

  await query(
    "UPDATE users SET profile_complete = true, onboarding_step = 4, updated_at = now() WHERE id = $1",
    [req.user!.sub]
  );

  const updated = await getProfile(req.user!.sub);
  if (!updated) return res.status(404).json({ error: "User not found" });
  res.json(mapProfile(updated));
});
