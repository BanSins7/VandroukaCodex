import { Router } from "express";
import { z } from "zod";
import { query, queryOne } from "../db.js";
import { requireAuth, type AuthedRequest } from "../auth/middleware.js";

export const profileRouter = Router();
profileRouter.use(requireAuth);

type ProfileRow = {
  id: string;
  email: string;
  name: string;
  avatar: string | null;
  is_verified: boolean;
  profile_json: Record<string, unknown>;
  preferences_json: Record<string, unknown>;
  notifications_json: Record<string, unknown>;
  privacy_json: Record<string, unknown>;
  billing_json: Record<string, unknown>;
  security_json: Record<string, unknown>;
};

function mapProfile(row: ProfileRow) {
  const profile = row.profile_json ?? {};
  const security = row.security_json ?? {};
  return {
    profile: {
      ...profile,
      name: row.name,
      email: row.email,
      avatar: row.avatar ?? profile.avatar ?? "",
    },
    preferences: row.preferences_json ?? {},
    notifications: row.notifications_json ?? {},
    privacy: row.privacy_json ?? {},
    billing: row.billing_json ?? {},
    security: {
      ...security,
      emailVerified: row.is_verified,
    },
    supportTickets: Array.isArray(profile.supportTickets) ? profile.supportTickets : [],
    deletedAt: typeof profile.deletedAt === "string" ? profile.deletedAt : null,
  };
}

async function getProfile(userId: string) {
  return queryOne<ProfileRow>(
    `SELECT id, email, name, avatar, is_verified,
            profile_json, preferences_json, notifications_json, privacy_json, billing_json, security_json
     FROM users WHERE id = $1`,
    [userId]
  );
}

profileRouter.get("/", async (req: AuthedRequest, res) => {
  const row = await getProfile(req.user!.sub);
  if (!row) return res.status(404).json({ error: "User not found" });
  res.json(mapProfile(row));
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
  const profilePatch = { ...(d.profile ?? {}) };
  if (d.supportTickets) profilePatch.supportTickets = d.supportTickets;
  if (d.deletedAt !== undefined) profilePatch.deletedAt = d.deletedAt;

  const nextName = typeof d.profile?.name === "string" && d.profile.name.trim() ? d.profile.name.trim() : null;
  const nextEmail = typeof d.profile?.email === "string" && d.profile.email.includes("@") ? d.profile.email.trim() : null;
  const nextAvatar = typeof d.profile?.avatar === "string" ? d.profile.avatar : null;

  if (nextEmail) {
    const conflict = await queryOne<{ id: string }>(
      "SELECT id FROM users WHERE lower(email) = lower($1) AND id <> $2",
      [nextEmail, req.user!.sub]
    );
    if (conflict) return res.status(409).json({ error: "Email already in use" });
  }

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
       updated_at = now()
     WHERE id = $10`,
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
      req.user!.sub,
    ]
  );

  const row = await getProfile(req.user!.sub);
  if (!row) return res.status(404).json({ error: "User not found" });
  res.json(mapProfile(row));
});
