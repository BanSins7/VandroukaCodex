import { Router } from "express";
import rateLimit from "express-rate-limit";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { query, queryOne } from "../db.js";
import type { UserRow } from "../db/types.js";
import { uuid } from "../lib/ids.js";
import { buildRegistrationDefaults } from "../profile/defaults.js";
import { isProfileSetupComplete } from "../profile/completion.js";
import type { ProfileRow } from "../profile/types.js";
import { signAccess, signRefresh, verifyRefresh, refreshExpiryDate } from "./jwt.js";
import { requireAuth, type AuthedRequest } from "./middleware.js";

export const authRouter = Router();

const authAttemptLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many attempts, try again later" },
});

function publicUser(u: UserRow & Partial<Pick<ProfileRow, "profile_complete" | "onboarding_step" | "profile_json">>) {
  const profileRow = {
    id: u.id,
    email: u.email,
    name: u.name,
    avatar: u.avatar,
    is_verified: u.is_verified,
    profile_complete: u.profile_complete ?? false,
    onboarding_step: u.onboarding_step ?? 0,
    profile_json: u.profile_json ?? {},
    preferences_json: {},
    notifications_json: {},
    privacy_json: {},
    billing_json: {},
    security_json: {},
    support_tickets_json: [],
    deleted_at: null,
  } satisfies ProfileRow;

  return {
    id: u.id,
    email: u.email,
    name: u.name,
    avatar: u.avatar ?? undefined,
    isVerified: !!u.is_verified,
    isGuest: false,
    profileComplete: isProfileSetupComplete(profileRow),
    onboardingStep: u.onboarding_step ?? 0,
  };
}

async function issueTokens(u: UserRow) {
  const accessToken = signAccess({ sub: u.id, email: u.email, name: u.name });
  const refreshToken = signRefresh({ sub: u.id });
  await query(
    `INSERT INTO refresh_tokens (token, user_id, expires_at) VALUES ($1, $2, $3)
     ON CONFLICT (token) DO UPDATE SET user_id = EXCLUDED.user_id, expires_at = EXCLUDED.expires_at`,
    [refreshToken, u.id, refreshExpiryDate()]
  );
  return { accessToken, refreshToken };
}

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(4),
  name: z.string().min(1).optional(),
});

authRouter.post("/register", authAttemptLimit, async (req, res) => {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });
    const { email, password, name } = parsed.data;
    const displayName = name?.trim() || email.split("@")[0] || "Traveler";
    const exists = await queryOne<{ id: string }>("SELECT id FROM users WHERE email = $1", [email]);
    if (exists) return res.status(409).json({ error: "Этот email уже зарегистрирован" });
    const id = uuid();
    const hash = bcrypt.hashSync(password, 10);
    const avatar = `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(email)}`;
    const defaults = buildRegistrationDefaults(displayName, email, avatar);
    await query(
      `INSERT INTO users (
         id, email, password_hash, name, avatar, is_verified,
         profile_json, preferences_json, notifications_json, privacy_json, billing_json, security_json,
         profile_complete, onboarding_step,
         created_at, updated_at
       ) VALUES ($1,$2,$3,$4,$5,true,$6::jsonb,$7::jsonb,$8::jsonb,$9::jsonb,$10::jsonb,$11::jsonb,false,0,now(),now())`,
      [
        id,
        email,
        hash,
        displayName,
        avatar,
        JSON.stringify(defaults.profile_json),
        JSON.stringify(defaults.preferences_json),
        JSON.stringify(defaults.notifications_json),
        JSON.stringify(defaults.privacy_json),
        JSON.stringify(defaults.billing_json),
        JSON.stringify(defaults.security_json),
      ]
    );
    const user = await queryOne<UserRow>("SELECT * FROM users WHERE id = $1", [id]);
    if (!user) return res.status(500).json({ error: "Failed to create user" });
    const tokens = await issueTokens(user);
    res.json({ user: publicUser(user), ...tokens });
  } catch (err) {
    console.error("[auth] register error:", err);
    res.status(500).json({ error: "Не удалось создать аккаунт. Проверьте подключение к базе данных." });
  }
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

authRouter.post("/login", authAttemptLimit, async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });
  const { email, password } = parsed.data;
  const user = await queryOne<UserRow>("SELECT * FROM users WHERE email = $1", [email]);
  if (!user) return res.status(401).json({ error: "Invalid credentials" });
  if (!bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: "Invalid credentials" });
  }
  const tokens = await issueTokens(user);
  res.json({ user: publicUser(user), ...tokens });
});

authRouter.post("/refresh", async (req, res) => {
  const refreshToken = req.body?.refreshToken;
  if (!refreshToken || typeof refreshToken !== "string") {
    return res.status(400).json({ error: "refreshToken required" });
  }
  const stored = await queryOne<{ user_id: string; expires_at: string }>(
    "SELECT user_id, expires_at FROM refresh_tokens WHERE token = $1",
    [refreshToken]
  );
  if (!stored) return res.status(401).json({ error: "Invalid refresh token" });
  if (new Date(stored.expires_at).getTime() < Date.now()) {
    await query("DELETE FROM refresh_tokens WHERE token = $1", [refreshToken]);
    return res.status(401).json({ error: "Refresh token expired" });
  }
  const payload = verifyRefresh(refreshToken);
  if (!payload) return res.status(401).json({ error: "Invalid refresh token" });
  const user = await queryOne<UserRow>("SELECT * FROM users WHERE id = $1", [stored.user_id]);
  if (!user) return res.status(401).json({ error: "User no longer exists" });
  await query("DELETE FROM refresh_tokens WHERE token = $1", [refreshToken]);
  const tokens = await issueTokens(user);
  res.json(tokens);
});

authRouter.post("/logout", async (req, res) => {
  const refreshToken = req.body?.refreshToken;
  if (typeof refreshToken === "string") {
    await query("DELETE FROM refresh_tokens WHERE token = $1", [refreshToken]);
  }
  res.status(204).end();
});

authRouter.get("/me", requireAuth, async (req: AuthedRequest, res) => {
  const user = await queryOne<UserRow>("SELECT * FROM users WHERE id = $1", [req.user!.sub]);
  if (!user) return res.status(404).json({ error: "User not found" });
  res.json(publicUser(user));
});

const profileSchema = z.object({ name: z.string().min(1).optional() });

authRouter.patch("/profile", requireAuth, async (req: AuthedRequest, res) => {
  const parsed = profileSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });
  const { name } = parsed.data;
  if (name) {
    await query("UPDATE users SET name = $1 WHERE id = $2", [name, req.user!.sub]);
  }
  const user = await queryOne<UserRow>("SELECT * FROM users WHERE id = $1", [req.user!.sub]);
  if (!user) return res.status(404).json({ error: "User not found" });
  res.json(publicUser(user));
});

authRouter.post("/forgot-password", async (req, res) => {
  const email = z.string().email().safeParse(req.body?.email);
  if (!email.success) return res.status(400).json({ error: "Invalid email" });
  const user = await queryOne<{ id: string }>("SELECT id FROM users WHERE email = $1", [
    email.data,
  ]);
  if (user) {
    const token = uuid();
    const expires = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    await query("UPDATE users SET reset_token = $1, reset_expires = $2 WHERE id = $3", [
      token,
      expires,
      user.id,
    ]);
    if (process.env.SMTP_HOST) {
      try {
        const nodemailer = await import("nodemailer");
        const transporter = nodemailer.createTransport({
          host: process.env.SMTP_HOST,
          port: Number(process.env.SMTP_PORT ?? 587),
          secure: false,
          auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
        });
        const appUrl = process.env.FRONTEND_URL ?? "http://localhost:3000";
        await transporter.sendMail({
          from: process.env.EMAIL_FROM ?? "Vandrouka <noreply@vandrouka.by>",
          to: email.data,
          subject: "Сброс пароля Vandrouka",
          text: `Перейдите по ссылке для сброса пароля: ${appUrl}/reset-password?token=${token}`,
        });
      } catch (err) {
        console.warn("[auth] forgot-password email failed:", err);
      }
    } else {
      console.log("[auth] reset token (dev):", token);
    }
  }
  res.json({ ok: true });
});

const resetPasswordSchema = z.object({
  token: z.string().min(1),
  password: z.string().min(4),
});

authRouter.post("/reset-password", async (req, res) => {
  const parsed = resetPasswordSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });
  const user = await queryOne<{ id: string }>(
    "SELECT id FROM users WHERE reset_token = $1 AND reset_expires > now()",
    [parsed.data.token]
  );
  if (!user) return res.status(400).json({ error: "Ссылка недействительна или истекла" });
  const hash = bcrypt.hashSync(parsed.data.password, 10);
  await query(
    "UPDATE users SET password_hash = $1, reset_token = NULL, reset_expires = NULL WHERE id = $2",
    [hash, user.id]
  );
  await query("DELETE FROM refresh_tokens WHERE user_id = $1", [user.id]);
  res.json({ ok: true, message: "Пароль изменён" });
});

authRouter.post("/resend-verification", (_req, res) => res.json({ ok: true }));
authRouter.get("/verify-email", (_req, res) => res.json({ ok: true }));

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(4),
});

authRouter.post("/change-password", requireAuth, async (req: AuthedRequest, res) => {
  const parsed = changePasswordSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });
  const user = await queryOne<{ id: string; password_hash: string }>(
    "SELECT id, password_hash FROM users WHERE id = $1",
    [req.user!.sub]
  );
  if (!user) return res.status(404).json({ error: "User not found" });
  if (!bcrypt.compareSync(parsed.data.currentPassword, user.password_hash)) {
    return res.status(400).json({ error: "Неверный текущий пароль" });
  }
  const hash = bcrypt.hashSync(parsed.data.newPassword, 10);
  await query("UPDATE users SET password_hash = $1, updated_at = now() WHERE id = $2", [
    hash,
    user.id,
  ]);
  res.json({ ok: true, message: "Пароль изменён" });
});

authRouter.delete("/me", requireAuth, async (req: AuthedRequest, res) => {
  await query("DELETE FROM refresh_tokens WHERE user_id = $1", [req.user!.sub]);
  await query("DELETE FROM users WHERE id = $1", [req.user!.sub]);
  res.json({ ok: true, message: "Аккаунт удалён" });
});

const oauthSchema = z.object({
  provider: z.enum(["google", "apple", "telegram"]),
  providerId: z.string().min(1),
  email: z.string().email(),
  name: z.string().min(1),
  avatar: z.string().optional(),
});

authRouter.post("/oauth", async (req, res) => {
  const parsed = oauthSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });
  const { provider, providerId, email, name, avatar } = parsed.data;

  let user = await queryOne<UserRow>(
    "SELECT * FROM users WHERE oauth_provider = $1 AND oauth_id = $2",
    [provider, providerId]
  );

  if (!user) {
    const byEmail = await queryOne<UserRow>("SELECT * FROM users WHERE email = $1", [email]);
    if (byEmail) {
      await query(
        "UPDATE users SET oauth_provider = $1, oauth_id = $2, updated_at = now() WHERE id = $3",
        [provider, providerId, byEmail.id]
      );
      user = byEmail;
    } else {
      const id = uuid();
      const seedAvatar =
        avatar ?? `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(email)}`;
      const defaults = buildRegistrationDefaults(name, email, seedAvatar);
      await query(
        `INSERT INTO users (
           id, email, password_hash, name, avatar, is_verified, oauth_provider, oauth_id,
           profile_json, preferences_json, notifications_json, privacy_json, billing_json, security_json,
           profile_complete, onboarding_step,
           created_at, updated_at
         ) VALUES ($1, $2, '', $3, $4, true, $5, $6, $7::jsonb, $8::jsonb, $9::jsonb, $10::jsonb, $11::jsonb, $12::jsonb, false, 0, now(), now())`,
        [
          id,
          email,
          name,
          seedAvatar,
          provider,
          providerId,
          JSON.stringify(defaults.profile_json),
          JSON.stringify(defaults.preferences_json),
          JSON.stringify(defaults.notifications_json),
          JSON.stringify(defaults.privacy_json),
          JSON.stringify(defaults.billing_json),
          JSON.stringify(defaults.security_json),
        ]
      );
      user = await queryOne<UserRow>("SELECT * FROM users WHERE id = $1", [id]);
    }
  }

  if (!user) return res.status(500).json({ error: "Failed to resolve user" });
  const tokens = await issueTokens(user);
  res.json({ user: publicUser(user), ...tokens });
});
