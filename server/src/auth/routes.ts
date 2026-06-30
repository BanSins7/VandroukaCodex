import { Router } from "express";
import rateLimit from "express-rate-limit";
import bcrypt from "bcryptjs";
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { query, queryOne, withTransaction } from "../db.js";
import type { UserRow } from "../db/types.js";
import { uuid } from "../lib/ids.js";
import { buildRegistrationDefaults } from "../profile/defaults.js";
import { isProfileSetupComplete } from "../profile/completion.js";
import type { ProfileRow } from "../profile/types.js";
import { signAccess, signRefresh, verifyRefresh, refreshExpiryDate } from "./jwt.js";
import { optionalAuth, requireAuth, type AuthedRequest } from "./middleware.js";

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

const EMAIL_VERIFICATION_CODE_TTL_MS =
  Math.max(1, Number(process.env.EMAIL_VERIFICATION_CODE_TTL_MINUTES ?? 15)) * 60 * 1000;

function shouldVerifyEmail(): boolean {
  return process.env.EMAIL_VERIFICATION_REQUIRED === "true" || Boolean(process.env.SMTP_HOST);
}

function generateVerificationCode(): string {
  const devCode = process.env.EMAIL_VERIFICATION_DEV_CODE?.trim();
  if (process.env.NODE_ENV !== "production" && devCode && /^\d{6}$/.test(devCode)) {
    return devCode;
  }
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

function hashVerificationCode(email: string, code: string): string {
  const secret = process.env.EMAIL_VERIFICATION_SECRET ?? process.env.JWT_SECRET ?? "dev-secret";
  return createHmac("sha256", secret)
    .update(`${email.trim().toLowerCase()}:${code.trim()}`)
    .digest("hex");
}

function safeCompareHex(a: string, b: string): boolean {
  const left = Buffer.from(a, "hex");
  const right = Buffer.from(b, "hex");
  return left.length === right.length && timingSafeEqual(left, right);
}

function newVerificationCodeForEmail(email: string) {
  const code = generateVerificationCode();
  return {
    code,
    hash: hashVerificationCode(email, code),
    expires: new Date(Date.now() + EMAIL_VERIFICATION_CODE_TTL_MS).toISOString(),
  };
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
    if (shouldVerifyEmail()) {
      const verification = newVerificationCodeForEmail(email);
      await query(
        `INSERT INTO users (
           id, email, password_hash, name, avatar, is_verified,
           profile_json, preferences_json, notifications_json, privacy_json, billing_json, security_json,
           profile_complete, onboarding_step,
           email_verification_code_hash, email_verification_expires, email_verification_sent_at,
           created_at, updated_at
         ) VALUES ($1,$2,$3,$4,$5,false,$6::jsonb,$7::jsonb,$8::jsonb,$9::jsonb,$10::jsonb,$11::jsonb,false,0,$12,$13,now(),now(),now())`,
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
          verification.hash,
          verification.expires,
        ]
      );
      await sendVerificationEmail(email, verification.code);
    } else {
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
      console.log("[auth] dev mode: email verification skipped, user auto-verified");
    }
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

async function sendVerificationEmail(email: string, code: string) {
  const appUrl = process.env.FRONTEND_URL ?? "http://localhost:3000";
  const verifyUrl = `${appUrl}/verify-email?email=${encodeURIComponent(email)}`;
  if (process.env.SMTP_HOST) {
    try {
      const nodemailer = await import("nodemailer");
      const smtpPort = Number(process.env.SMTP_PORT ?? 587);
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: smtpPort,
        secure: process.env.SMTP_SECURE === "true" || smtpPort === 465,
        auth: process.env.SMTP_USER
          ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
          : undefined,
      });
      await transporter.sendMail({
        from: process.env.EMAIL_FROM ?? "Vandrouka <noreply@vandrouka.by>",
        to: email,
        subject: "Vandrouka email confirmation code",
        text: `Your Vandrouka confirmation code: ${code}\n\nEnter it here: ${verifyUrl}\nThe code expires in ${Math.round(EMAIL_VERIFICATION_CODE_TTL_MS / 60000)} minutes.`,
        html: `<div style="font-family:Inter,Arial,sans-serif;max-width:520px;margin:0 auto;padding:28px;border:1px solid #e2e8f0;border-radius:18px;background:#f8fafc;color:#1f2937"><h1 style="margin:0 0 12px;color:#4D7895">Vandrouka email confirmation</h1><p style="line-height:1.6;margin:0 0 18px">Enter this code to confirm your email:</p><div style="font-size:34px;letter-spacing:8px;font-weight:800;padding:16px 18px;border-radius:14px;background:#ffffff;border:1px solid #dbe3ea;text-align:center">${code}</div><p style="line-height:1.6;color:#64748b">The code expires in ${Math.round(EMAIL_VERIFICATION_CODE_TTL_MS / 60000)} minutes.</p><a href="${verifyUrl}" style="display:inline-block;margin-top:8px;padding:13px 20px;border-radius:10px;background:#4D7895;color:#fff;text-decoration:none;font-weight:700">Open confirmation page</a></div>`,
      });
    } catch (err) {
      console.warn("[auth] verification email failed:", err);
    }
  } else {
    console.log(`[auth] verification code for ${email}: ${code}`);
  }
}

authRouter.post("/resend-verification", requireAuth, async (req: AuthedRequest, res) => {
  const user = await queryOne<UserRow & { is_verified: boolean }>(
    "SELECT id, email, is_verified FROM users WHERE id = $1",
    [req.user!.sub]
  );
  if (!user) return res.status(404).json({ error: "User not found" });
  if (user.is_verified) return res.json({ ok: true, message: "Email already verified" });

  const verification = newVerificationCodeForEmail(user.email);
  await query(
    `UPDATE users
     SET email_verification_token = NULL,
         email_verification_code_hash = $1,
         email_verification_expires = $2,
         email_verification_sent_at = now()
     WHERE id = $3`,
    [verification.hash, verification.expires, user.id]
  );
  await sendVerificationEmail(user.email, verification.code);
  res.json({ ok: true });
});

const verifyEmailCodeSchema = z.object({
  code: z.string().trim().regex(/^\d{6}$/),
  email: z.string().email().optional(),
});

authRouter.post("/verify-email", authAttemptLimit, optionalAuth, async (req: AuthedRequest, res) => {
  const parsed = verifyEmailCodeSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid code" });

  const email = parsed.data.email?.trim().toLowerCase();
  const user = req.user?.sub
    ? await queryOne<
        UserRow & {
          email_verification_code_hash: string | null;
          email_verification_expires: string | null;
        }
      >(
        "SELECT * FROM users WHERE id = $1",
        [req.user.sub]
      )
    : email
      ? await queryOne<
          UserRow & {
            email_verification_code_hash: string | null;
            email_verification_expires: string | null;
          }
        >(
          "SELECT * FROM users WHERE lower(email) = $1",
          [email]
        )
      : null;

  if (!user) return res.status(404).json({ error: "User not found" });
  if (user.is_verified) {
    const tokens = await issueTokens(user);
    return res.json({ user: publicUser(user), ...tokens });
  }

  if (!user.email_verification_code_hash || !user.email_verification_expires) {
    return res.status(400).json({ error: "Verification code was not requested" });
  }
  if (new Date(user.email_verification_expires).getTime() < Date.now()) {
    return res.status(400).json({ error: "Verification code expired. Request a new code." });
  }

  const candidateHash = hashVerificationCode(user.email, parsed.data.code);
  if (!safeCompareHex(candidateHash, user.email_verification_code_hash)) {
    return res.status(400).json({ error: "Invalid verification code" });
  }

  await query(
    `UPDATE users
     SET is_verified = true,
         email_verification_token = NULL,
         email_verification_code_hash = NULL,
         email_verification_expires = NULL,
         email_verification_sent_at = NULL,
         updated_at = now()
     WHERE id = $1`,
    [user.id]
  );

  const fullUser = await queryOne<UserRow>("SELECT * FROM users WHERE id = $1", [user.id]);
  if (!fullUser) return res.status(404).json({ error: "User not found" });
  const tokens = await issueTokens(fullUser);
  res.json({ user: publicUser(fullUser), ...tokens });
});

authRouter.get("/verify-email", async (req, res) => {
  const token = String(req.query.token ?? "").trim();
  if (!token) return res.status(400).json({ error: "Token required" });

  const user = await queryOne<{ id: string; email_verification_expires: string }>(
    "SELECT id, email_verification_expires FROM users WHERE email_verification_token = $1",
    [token]
  );
  if (!user) return res.status(400).json({ error: "Ссылка недействительна" });
  if (new Date(user.email_verification_expires).getTime() < Date.now()) {
    return res.status(400).json({ error: "Ссылка истекла. Запросите новую." });
  }

  await query(
    `UPDATE users
     SET is_verified = true,
         email_verification_token = NULL,
         email_verification_code_hash = NULL,
         email_verification_expires = NULL,
         email_verification_sent_at = NULL,
         updated_at = now()
     WHERE id = $1`,
    [user.id]
  );

  const fullUser = await queryOne<UserRow>("SELECT * FROM users WHERE id = $1", [user.id]);
  if (!fullUser) return res.status(404).json({ error: "User not found" });

  const tokens = await issueTokens(fullUser);
  res.json({ user: publicUser(fullUser), ...tokens });
});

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

const deleteAccountSchema = z.object({
  password: z.string().min(1).optional(),
});

authRouter.delete("/me", requireAuth, async (req: AuthedRequest, res) => {
  const parsed = deleteAccountSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });
  const user = await queryOne<{ id: string; password_hash: string; oauth_provider: string | null }>(
    "SELECT id, password_hash, oauth_provider FROM users WHERE id = $1",
    [req.user!.sub]
  );
  if (!user) return res.status(404).json({ error: "User not found" });

  if (user.password_hash && parsed.data.password !== undefined) {
    if (!bcrypt.compareSync(parsed.data.password, user.password_hash)) {
      return res.status(400).json({ error: "Неверный пароль" });
    }
  }

  const ownedTrips = await query<{ id: string }>(
    "SELECT id FROM trips WHERE owner_id = $1",
    [user.id]
  );

  await withTransaction(async (client) => {
    for (const trip of ownedTrips) {
      const otherMembers = await client.query<{ user_id: string }>(
        "SELECT user_id FROM trip_members WHERE trip_id = $1 AND user_id != $2 ORDER BY joined_at ASC LIMIT 1",
        [trip.id, user.id]
      );
      if (otherMembers.rows[0]) {
        await client.query(
          "UPDATE trips SET owner_id = $1, updated_at = now() WHERE id = $2",
          [otherMembers.rows[0].user_id, trip.id]
        );
        await client.query(
          "UPDATE trip_members SET role = 'organizer' WHERE trip_id = $1 AND user_id = $2",
          [trip.id, otherMembers.rows[0].user_id]
        );
      }
      await client.query(
        "DELETE FROM trip_members WHERE trip_id = $1 AND user_id = $2",
        [trip.id, user.id]
      );
    }

    const soloTrips = await client.query<{ id: string }>(
      `SELECT t.id FROM trips t
       LEFT JOIN trip_members tm ON tm.trip_id = t.id AND tm.user_id != $1
       WHERE t.owner_id = $1 AND tm.user_id IS NULL`,
      [user.id]
    );
    if (soloTrips.rows.length > 0) {
      const soloIds = soloTrips.rows.map((r) => r.id);
      await client.query(
        `DELETE FROM trips WHERE id = ANY($1::text[])`,
        [soloIds]
      );
    }

    await client.query("DELETE FROM friendships WHERE user_id = $1 OR friend_id = $1", [user.id]);
    await client.query("DELETE FROM refresh_tokens WHERE user_id = $1", [user.id]);
    await client.query("DELETE FROM users WHERE id = $1", [user.id]);
  });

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
  try {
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
  } catch (err) {
    console.error("[auth] oauth failed", err);
    res.status(503).json({ error: "Auth service temporarily unavailable" });
  }
});
