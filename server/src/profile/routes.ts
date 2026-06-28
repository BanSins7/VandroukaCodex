import { Router } from "express";
import { z } from "zod";
import { query, queryOne } from "../db.js";
import { requireAuth, type AuthedRequest } from "../auth/middleware.js";
import {
  DEFAULT_BILLING,
  DEFAULT_NOTIFICATIONS,
  DEFAULT_PREFERENCES,
  DEFAULT_PRIVACY,
  DEFAULT_PROFILE_FIELDS,
  DEFAULT_SECURITY,
  mergeProfileSection,
} from "./defaults.js";
import { hasRequiredProfileFields, isProfileSetupComplete } from "./completion.js";
import type { ProfileRow } from "./types.js";

export const profileRouter = Router();
profileRouter.use(requireAuth);

function mapProfile(row: ProfileRow) {
  const storedProfile = row.profile_json ?? {};
  const security = mergeProfileSection(DEFAULT_SECURITY, row.security_json);

  return {
    profile: mergeProfileSection(
      {
        ...DEFAULT_PROFILE_FIELDS,
        name: row.name,
        email: row.email,
        avatar: row.avatar ?? "",
      },
      storedProfile
    ),
    preferences: mergeProfileSection(DEFAULT_PREFERENCES, row.preferences_json),
    notifications: mergeProfileSection(DEFAULT_NOTIFICATIONS, row.notifications_json),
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
            profile_json, preferences_json, notifications_json, privacy_json,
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
        preferences: payload.preferences,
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
  preferences: z.record(z.unknown()).optional(),
  notifications: z.record(z.unknown()).optional(),
  privacy: z.record(z.unknown()).optional(),
  billing: z.record(z.unknown()).optional(),
  security: z.record(z.unknown()).optional(),
  supportTickets: z.array(z.unknown()).optional(),
  deletedAt: z.string().nullable().optional(),
});

profileRouter.patch("/", async (req: AuthedRequest, res) => {
  const parsed = profilePatchSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });
  const d = parsed.data;

  const nextName =
    typeof d.profile?.name === "string" && d.profile.name.trim() ? d.profile.name.trim() : null;
  const nextEmail =
    typeof d.profile?.email === "string" && d.profile.email.includes("@")
      ? d.profile.email.trim()
      : null;
  const nextAvatar = typeof d.profile?.avatar === "string" ? d.profile.avatar : null;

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

  await query(
    `UPDATE users SET
       name = COALESCE($1, name),
       email = COALESCE($2, email),
       avatar = COALESCE($3, avatar),
       profile_json = profile_json || $4::jsonb,
       preferences_json = preferences_json || $5::jsonb,
       notifications_json = notifications_json || $6::jsonb,
       privacy_json = privacy_json || $7::jsonb,
       billing_json = billing_json || $8::jsonb,
       security_json = security_json || $9::jsonb,
       support_tickets_json = CASE WHEN $10::jsonb IS NULL THEN support_tickets_json ELSE $10::jsonb END,
       deleted_at = CASE WHEN $11::timestamptz IS NULL AND $12::boolean THEN NULL WHEN $11::timestamptz IS NULL THEN deleted_at ELSE $11::timestamptz END,
       updated_at = now()
     WHERE id = $13`,
    [
      nextName,
      nextEmail,
      nextAvatar,
      JSON.stringify(profilePatch),
      JSON.stringify(d.preferences ?? {}),
      JSON.stringify(d.notifications ?? {}),
      JSON.stringify(d.privacy ?? {}),
      JSON.stringify(d.billing ?? {}),
      JSON.stringify(d.security ?? {}),
      d.supportTickets ? JSON.stringify(d.supportTickets) : null,
      d.deletedAt ? d.deletedAt : null,
      d.deletedAt === null,
      req.user!.sub,
    ]
  );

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
       preferences_json = $2::jsonb,
       notifications_json = $3::jsonb,
       privacy_json = $4::jsonb,
       billing_json = $5::jsonb,
       security_json = $6::jsonb,
       support_tickets_json = '[]'::jsonb,
       deleted_at = NULL,
       updated_at = now()
     WHERE id = $7`,
    [
      JSON.stringify({
        ...DEFAULT_PROFILE_FIELDS,
        name: row.name,
        email: row.email,
        avatar: row.avatar ?? "",
      }),
      JSON.stringify(DEFAULT_PREFERENCES),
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
  step: z.number().int().min(0).max(5),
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
    "UPDATE users SET profile_complete = true, onboarding_step = 5, updated_at = now() WHERE id = $1",
    [req.user!.sub]
  );

  const updated = await getProfile(req.user!.sub);
  if (!updated) return res.status(404).json({ error: "User not found" });
  res.json(mapProfile(updated));
});
