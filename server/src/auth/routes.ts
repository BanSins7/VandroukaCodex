import { Router, type NextFunction, type Request, type Response } from "express";
import rateLimit from "express-rate-limit";
import bcrypt from "bcryptjs";
import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { query, queryOne, withTransaction } from "../db.js";
import type { UserRow } from "../db/types.js";
import { uuid } from "../lib/ids.js";
import { buildRegistrationDefaults } from "../profile/defaults.js";
import { isProfileSetupComplete } from "../profile/completion.js";
import type { ProfileRow } from "../profile/types.js";
import { signAccess, signRefresh, verifyRefresh, refreshExpiryDate } from "./jwt.js";
import { optionalAuth, requireAuth, type AuthedRequest } from "./middleware.js";
import { isEmailDeliveryConfigured, sendMail } from "../lib/email.js";

export const authRouter = Router();

const authAttemptLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many attempts, try again later", code: "VERIFICATION_CODE_RATE_LIMITED" },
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

function publicFrontendUrl(): string {
  return (
    process.env.PUBLIC_APP_URL?.trim() ||
    (process.env.NODE_ENV === "production"
      ? "https://beltripplanner.com"
      : process.env.FRONTEND_URL?.trim()) ||
    "http://localhost:3000"
  ).replace(/\/$/, "");
}

function shouldVerifyEmail(): boolean {
  return process.env.EMAIL_VERIFICATION_REQUIRED !== "false";
}

function temporaryVerificationCode(): string | null {
  if (process.env.EMAIL_VERIFICATION_TEMPORARY_BYPASS !== "true") return null;
  const code = process.env.EMAIL_VERIFICATION_TEMPORARY_CODE?.trim() || "000000";
  return /^\d{6}$/.test(code) ? code : null;
}

function generateVerificationCode(allowTemporaryCode = false): string {
  const temporaryCode = allowTemporaryCode ? temporaryVerificationCode() : null;
  if (temporaryCode) return temporaryCode;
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

function newVerificationCodeForEmail(email: string, allowTemporaryCode = false) {
  const code = generateVerificationCode(allowTemporaryCode);
  return {
    code,
    token: randomBytes(32).toString("hex"),
    hash: hashVerificationCode(email, code),
    expires: new Date(Date.now() + EMAIL_VERIFICATION_CODE_TTL_MS).toISOString(),
  };
}

async function storeVerificationCode(userId: string, email: string, allowTemporaryCode = false) {
  const verification = newVerificationCodeForEmail(email, allowTemporaryCode);
  await withTransaction(async (client) => {
    await client.query(
      `UPDATE users
       SET email_verification_token = $1,
           email_verification_code_hash = $2,
           email_verification_expires = $3,
           email_verification_sent_at = now(),
           updated_at = now()
       WHERE id = $4`,
      [verification.token, verification.hash, verification.expires, userId]
    );
    await client.query(
      `INSERT INTO email_verification_challenges
         (id, user_id, token, code_hash, expires_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [uuid(), userId, verification.token, verification.hash, verification.expires]
    );
    await client.query(
      `DELETE FROM email_verification_challenges
       WHERE user_id = $1
         AND (expires_at < now() - interval '1 day' OR consumed_at < now() - interval '1 day')`,
      [userId]
    );
  });
  return verification;
}

async function completeEmailVerification(userId: string) {
  await withTransaction(async (client) => {
    await client.query(
      `UPDATE email_verification_challenges
       SET consumed_at = now()
       WHERE user_id = $1 AND consumed_at IS NULL`,
      [userId]
    );
    await client.query(
      `UPDATE users
       SET is_verified = true,
           email_verification_token = NULL,
           email_verification_code_hash = NULL,
           email_verification_expires = NULL,
           email_verification_sent_at = NULL,
           updated_at = now()
       WHERE id = $1`,
      [userId]
    );
  });
}

async function deliverRegistrationVerification(
  email: string,
  verification: Awaited<ReturnType<typeof storeVerificationCode>>
): Promise<boolean> {
  if (temporaryVerificationCode()) return false;
  await sendVerificationEmail(email, verification.code, "verify", verification.token);
  return true;
}

class EmailDeliveryUnavailableError extends Error {
  constructor() {
    super("Сервис отправки писем временно недоступен. Повторите попытку через минуту.");
    this.name = "EmailDeliveryUnavailableError";
  }
}

function emailDeliveryError(res: Response) {
  return res.status(503).json({
    error: "Сервис отправки писем временно недоступен. Повторите попытку через минуту.",
    code: "EMAIL_SEND_FAILED",
  });
}

const registerSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(8),
  name: z.string().min(1).optional(),
});

function sendAuthValidationError(
  res: Response,
  error: z.ZodError,
  mode: "register" | "login"
) {
  const issue = error.issues[0];
  const field = issue?.path[0];
  if (field === "email") {
    return res.status(400).json({ error: "Введите корректный email", code: "INVALID_EMAIL" });
  }
  if (field === "password") {
    if (mode === "register") {
      return res.status(400).json({
        error: "Пароль должен содержать минимум 8 символов",
        code: "PASSWORD_TOO_SHORT",
        minLength: 8,
      });
    }
    return res.status(400).json({ error: "Введите пароль", code: "PASSWORD_REQUIRED" });
  }
  if (field === "name") {
    return res.status(400).json({ error: "Введите имя", code: "NAME_REQUIRED" });
  }
  return res.status(400).json({ error: "Проверьте введённые данные", code: "AUTH_PAYLOAD_INVALID" });
}

authRouter.post("/register", authAttemptLimit, async (req, res) => {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) return sendAuthValidationError(res, parsed.error, "register");
    const { email, password, name } = parsed.data;
    const normalizedEmail = email.trim().toLowerCase();
    const displayName = name?.trim() || normalizedEmail.split("@")[0] || "Traveler";
    const existing = await queryOne<{ id: string; is_verified: boolean }>(
      "SELECT id, is_verified FROM users WHERE lower(email) = $1",
      [normalizedEmail]
    );
    if (existing?.is_verified) {
      return res.status(409).json({
        error: "Этот email уже зарегистрирован",
        code: "EMAIL_ALREADY_REGISTERED",
      });
    }
    if (shouldVerifyEmail() && !isEmailDeliveryConfigured() && !temporaryVerificationCode()) {
      return emailDeliveryError(res);
    }
    if (existing && !shouldVerifyEmail()) {
      return res.status(409).json({
        error: "Аккаунт уже создан. Войдите с паролем, указанным при регистрации.",
        code: "ACCOUNT_EXISTS_UNVERIFIED",
      });
    }
    const hash = bcrypt.hashSync(password, 10);
    const avatar = `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(normalizedEmail)}`;
    const defaults = buildRegistrationDefaults(displayName, normalizedEmail, avatar);
    if (existing && !existing.is_verified) {
      await query(
        `UPDATE users
         SET password_hash = $1,
             name = $2,
             avatar = COALESCE(avatar, $3),
             profile_json = COALESCE(profile_json, $4::jsonb),
             notifications_json = COALESCE(notifications_json, $5::jsonb),
             privacy_json = COALESCE(privacy_json, $6::jsonb),
             billing_json = COALESCE(billing_json, $7::jsonb),
             security_json = COALESCE(security_json, $8::jsonb),
             updated_at = now()
         WHERE id = $9`,
        [
          hash,
          displayName,
          avatar,
          JSON.stringify(defaults.profile_json),
          JSON.stringify(defaults.notifications_json),
          JSON.stringify(defaults.privacy_json),
          JSON.stringify(defaults.billing_json),
          JSON.stringify(defaults.security_json),
          existing.id,
        ]
      );
      const verification = await storeVerificationCode(existing.id, normalizedEmail, true);
      const delivered = await deliverRegistrationVerification(normalizedEmail, verification);
      return res.status(202).json({
        ok: true,
        verificationRequired: true,
        temporaryVerification: !delivered,
        email: normalizedEmail,
        message: delivered
          ? "Мы отправили новый код подтверждения на вашу почту."
          : "Используйте временный код подтверждения.",
      });
    }

    const id = uuid();
    await query(
      `INSERT INTO users (
         id, email, password_hash, name, avatar, is_verified,
         profile_json, notifications_json, privacy_json, billing_json, security_json,
         profile_complete, onboarding_step,
         created_at, updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9::jsonb,$10::jsonb,$11::jsonb,false,0,now(),now())`,
      [
        id,
        normalizedEmail,
        hash,
        displayName,
        avatar,
        !shouldVerifyEmail(),
        JSON.stringify(defaults.profile_json),
        JSON.stringify(defaults.notifications_json),
        JSON.stringify(defaults.privacy_json),
        JSON.stringify(defaults.billing_json),
        JSON.stringify(defaults.security_json),
      ]
    );
    const user = await queryOne<UserRow>("SELECT * FROM users WHERE id = $1", [id]);
    if (!user) return res.status(500).json({ error: "Failed to create user" });

    if (shouldVerifyEmail()) {
      const verification = await storeVerificationCode(id, normalizedEmail, true);
      const delivered = await deliverRegistrationVerification(normalizedEmail, verification);
      return res.status(201).json({
        ok: true,
        verificationRequired: true,
        temporaryVerification: !delivered,
        email: normalizedEmail,
        message: delivered
          ? "Код подтверждения отправлен на вашу почту."
          : "Используйте временный код подтверждения.",
      });
    }

    console.log("[auth] password account activated without email verification");
    const tokens = await issueTokens(user);
    res.json({ user: publicUser(user), ...tokens });
  } catch (err) {
    console.error("[auth] register error:", err);
    if (err instanceof EmailDeliveryUnavailableError) return emailDeliveryError(res);
    res.status(500).json({ error: "Не удалось создать аккаунт. Проверьте подключение к базе данных." });
  }
});

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

authRouter.post("/login", authAttemptLimit, async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return sendAuthValidationError(res, parsed.error, "login");
  const { email, password } = parsed.data;
  const normalizedEmail = email.trim().toLowerCase();
  const user = await queryOne<UserRow>("SELECT * FROM users WHERE lower(email) = $1", [normalizedEmail]);
  if (!user) {
    return res.status(401).json({
      error: "Аккаунт с таким email не найден",
      code: "ACCOUNT_NOT_FOUND",
    });
  }
  if (!bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: "Неверный пароль", code: "INVALID_PASSWORD" });
  }
  if (!user.is_verified && !shouldVerifyEmail()) {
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
    user.is_verified = true;
  }
  if (!user.is_verified && shouldVerifyEmail()) {
    if (!isEmailDeliveryConfigured() && !temporaryVerificationCode()) return emailDeliveryError(res);
    const verification = await storeVerificationCode(user.id, user.email, true);
    try {
      const delivered = await deliverRegistrationVerification(user.email, verification);
      return res.status(403).json({
        error: delivered
          ? "Подтвердите email кодом из письма."
          : "Введите временный код подтверждения.",
        verificationRequired: true,
        temporaryVerification: !delivered,
        email: user.email,
      });
    } catch (err) {
      console.error("[auth] login verification email failed:", err);
      return emailDeliveryError(res);
    }
  }
  const tokens = await issueTokens(user);
  res.json({ user: publicUser(user), ...tokens });
});

const emailCodeSchema = z.object({
  email: z.string().email(),
});

authRouter.post("/email-code", authAttemptLimit, async (req, res) => {
  const parsed = emailCodeSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Valid email required" });

  const normalizedEmail = parsed.data.email.trim().toLowerCase();
  const temporaryCode = temporaryVerificationCode();
  if (!isEmailDeliveryConfigured() && !temporaryCode) return emailDeliveryError(res);
  const user = await queryOne<UserRow>("SELECT * FROM users WHERE lower(email) = $1", [normalizedEmail]);
  const temporaryVerification = Boolean(temporaryCode && user && !user.is_verified);
  if (user) {
    const verification = await storeVerificationCode(user.id, user.email, temporaryVerification);
    try {
      if (!temporaryVerification) {
        await sendVerificationEmail(
          user.email,
          verification.code,
          user.is_verified ? "login" : "verify",
          verification.token
        );
      }
    } catch (err) {
      console.error("[auth] email-code delivery failed:", err);
      return emailDeliveryError(res);
    }
  }

  res.json({
    ok: true,
    email: normalizedEmail,
    message: "Если аккаунт существует, введите полученный код подтверждения.",
  });
});

authRouter.post("/refresh", async (req, res) => {
  const refreshToken = req.body?.refreshToken;
  if (!refreshToken || typeof refreshToken !== "string") {
    return res.status(400).json({ error: "refreshToken required" });
  }
  // Consume in one statement so replay and concurrent refresh attempts cannot both succeed.
  const stored = await queryOne<{ user_id: string; expires_at: string }>(
    "DELETE FROM refresh_tokens WHERE token = $1 RETURNING user_id, expires_at",
    [refreshToken]
  );
  if (!stored) return res.status(401).json({ error: "Invalid refresh token" });
  if (new Date(stored.expires_at).getTime() < Date.now()) {
    return res.status(401).json({ error: "Refresh token expired" });
  }
  const payload = verifyRefresh(refreshToken);
  if (!payload) return res.status(401).json({ error: "Invalid refresh token" });
  const user = await queryOne<UserRow>("SELECT * FROM users WHERE id = $1", [stored.user_id]);
  if (!user) return res.status(401).json({ error: "User no longer exists" });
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
  if (!isEmailDeliveryConfigured()) return emailDeliveryError(res);
  const email = z.string().email().safeParse(req.body?.email);
  if (!email.success) return res.status(400).json({ error: "Invalid email" });
  const normalizedEmail = email.data.trim().toLowerCase();
  const user = await queryOne<{ id: string; email: string }>(
    "SELECT id, email FROM users WHERE lower(email) = $1",
    [normalizedEmail]
  );
  if (user) {
    const token = uuid();
    const expires = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    await query("UPDATE users SET reset_token = $1, reset_expires = $2 WHERE id = $3", [
      token,
      expires,
      user.id,
    ]);
    const appUrl = publicFrontendUrl();
    await sendMail({
      to: user.email,
      subject: "Сброс пароля BELTRIP",
      text: `Перейдите по ссылке для сброса пароля: ${appUrl}/reset-password?token=${token}`,
    }).catch((err) => console.warn("[auth] forgot-password email failed:", err));
    if (process.env.NODE_ENV !== "production") {
      console.log("[auth] reset token (dev):", token);
    }
  }
  res.json({ ok: true });
});

const resetPasswordSchema = z.object({
  token: z.string().min(1),
  password: z.string().min(8),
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

type EmailCodePurpose = "verify" | "login";

async function sendVerificationEmail(
  email: string,
  code: string,
  purpose: EmailCodePurpose = "verify",
  token?: string
) {
  const appUrl = publicFrontendUrl();
  const verifyUrl = token
    ? `${appUrl}/verify-email?token=${encodeURIComponent(token)}`
    : `${appUrl}/verify-email?email=${encodeURIComponent(email)}`;
  const ttlMinutes = Math.round(EMAIL_VERIFICATION_CODE_TTL_MS / 60000);
  const isLogin = purpose === "login";
  const subject = isLogin ? "Код для входа в BELTRIP" : "Код подтверждения BELTRIP";
  const title = isLogin ? "Вход в BELTRIP" : "Подтвердите email";
  const intro = isLogin
    ? "Введите этот код на странице входа, чтобы открыть свой аккаунт."
    : "Введите этот код, чтобы завершить регистрацию и активировать аккаунт.";
  const sent = await sendMail({
    to: email,
    subject,
    text: `${title}\n\n${intro}\n\nКод: ${code}\n\nОткрыть страницу: ${verifyUrl}\nКод действует ${ttlMinutes} минут.`,
    html: `
      <div style="margin:0;padding:28px;background:#f4f7f5;font-family:Inter,Arial,sans-serif;color:#23312b">
        <div style="max-width:560px;margin:0 auto;border:1px solid #d8e2dc;border-radius:18px;background:#ffffff;overflow:hidden">
          <div style="padding:24px 28px;background:#274c3f;color:#ffffff">
            <div style="font-size:13px;letter-spacing:.08em;text-transform:uppercase;opacity:.78">BELTRIP</div>
            <h1 style="margin:10px 0 0;font-size:24px;line-height:1.2">${title}</h1>
          </div>
          <div style="padding:28px">
            <p style="margin:0 0 18px;font-size:15px;line-height:1.65;color:#4c5f55">${intro}</p>
            <div style="margin:0 0 18px;padding:18px;border:1px solid #d8e2dc;border-radius:14px;background:#f8fbf9;text-align:center;font-size:34px;line-height:1;font-weight:800;letter-spacing:8px;color:#274c3f">${code}</div>
            <p style="margin:0 0 20px;font-size:13px;line-height:1.55;color:#68776f">Код действует ${ttlMinutes} минут. Если это были не вы, письмо можно просто проигнорировать.</p>
            <a href="${verifyUrl}" style="display:inline-block;padding:12px 18px;border-radius:10px;background:#274c3f;color:#ffffff;text-decoration:none;font-weight:700">Открыть BELTRIP</a>
          </div>
        </div>
      </div>
    `,
  });
  if (!sent) throw new EmailDeliveryUnavailableError();
}

authRouter.post("/verification-code", authAttemptLimit, optionalAuth, async (req: AuthedRequest, res) => {
  const email = z.string().email().optional().safeParse(req.body?.email);
  if (!email.success) return res.status(400).json({ error: "Invalid email" });

  const user = req.user?.sub
    ? await queryOne<UserRow & { is_verified: boolean }>(
        "SELECT id, email, is_verified FROM users WHERE id = $1",
        [req.user.sub]
      )
    : email.data
      ? await queryOne<UserRow & { is_verified: boolean }>(
          "SELECT id, email, is_verified FROM users WHERE lower(email) = $1",
          [email.data.trim().toLowerCase()]
        )
      : null;
  if (!user) return res.status(404).json({ error: "User not found" });
  if (user.is_verified) return res.json({ ok: true, message: "Email already verified" });

  const verification = await storeVerificationCode(user.id, user.email, true);
  try {
    const delivered = await deliverRegistrationVerification(user.email, verification);
    return res.json({
      ok: true,
      temporaryVerification: !delivered,
      message: delivered ? undefined : "Используйте временный код подтверждения.",
    });
  } catch (err) {
    console.error("[auth] verification email delivery failed:", err);
    return emailDeliveryError(res);
  }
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

  if (!user.email_verification_code_hash || !user.email_verification_expires) {
    return res.status(400).json({ error: "Verification code was not requested" });
  }
  if (new Date(user.email_verification_expires).getTime() < Date.now()) {
    return res.status(400).json({ error: "Verification code expired. Request a new code." });
  }

  const candidateHash = hashVerificationCode(user.email, parsed.data.code);
  const challenge = await queryOne<{ id: string }>(
    `SELECT id
     FROM email_verification_challenges
     WHERE user_id = $1
       AND code_hash = $2
       AND consumed_at IS NULL
       AND expires_at > now()
     ORDER BY created_at DESC
     LIMIT 1`,
    [user.id, candidateHash]
  );
  const matchesLegacyCode = safeCompareHex(candidateHash, user.email_verification_code_hash);
  if (!challenge && !matchesLegacyCode) {
    return res.status(400).json({ error: "Invalid verification code" });
  }

  await completeEmailVerification(user.id);

  const fullUser = await queryOne<UserRow>("SELECT * FROM users WHERE id = $1", [user.id]);
  if (!fullUser) return res.status(404).json({ error: "User not found" });
  const tokens = await issueTokens(fullUser);
  res.json({ user: publicUser(fullUser), ...tokens });
});

authRouter.get("/verify-email", async (req, res) => {
  const token = String(req.query.token ?? "").trim();
  if (!token) return res.status(400).json({ error: "Token required" });

  const challenge = await queryOne<{ user_id: string; expires_at: string; consumed_at: string | null }>(
    `SELECT user_id, expires_at, consumed_at
     FROM email_verification_challenges
     WHERE token = $1`,
    [token]
  );
  if (challenge?.consumed_at) return res.status(400).json({ error: "Ссылка уже использована" });
  if (challenge && new Date(challenge.expires_at).getTime() < Date.now()) {
    return res.status(400).json({ error: "Ссылка истекла. Запросите новую." });
  }

  const user = challenge
    ? { id: challenge.user_id, email_verification_expires: challenge.expires_at }
    : await queryOne<{ id: string; email_verification_expires: string }>(
        "SELECT id, email_verification_expires FROM users WHERE email_verification_token = $1",
        [token]
      );
  if (!user) return res.status(400).json({ error: "Ссылка недействительна" });
  if (new Date(user.email_verification_expires).getTime() < Date.now()) {
    return res.status(400).json({ error: "Ссылка истекла. Запросите новую." });
  }

  await completeEmailVerification(user.id);

  const fullUser = await queryOne<UserRow>("SELECT * FROM users WHERE id = $1", [user.id]);
  if (!fullUser) return res.status(404).json({ error: "User not found" });

  const tokens = await issueTokens(fullUser);
  res.json({ user: publicUser(fullUser), ...tokens });
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8),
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

  await withTransaction(async (client) => {
    const ownedTrips = await client.query<{ id: string }>(
      "SELECT id::text AS id FROM trips WHERE owner_id = $1 FOR UPDATE",
      [user.id],
    );

    for (const trip of ownedTrips.rows) {
      const otherMembers = await client.query<{ user_id: string }>(
        "SELECT user_id::text AS user_id FROM trip_members WHERE trip_id = $1 AND user_id != $2 ORDER BY joined_at ASC LIMIT 1",
        [trip.id, user.id],
      );
      const successor = otherMembers.rows[0]?.user_id;

      if (!successor) {
        // A personal trip has nobody to inherit it. Deleting the trip first lets
        // all trip-scoped rows disappear via their normal ON DELETE CASCADE rules.
        await client.query("DELETE FROM trips WHERE id = $1", [trip.id]);
        continue;
      }

      await client.query(
        "UPDATE trips SET owner_id = $1, updated_at = now() WHERE id = $2",
        [successor, trip.id],
      );
      await client.query(
        "UPDATE trip_members SET role = 'organizer' WHERE trip_id = $1 AND user_id = $2",
        [trip.id, successor],
      );
    }

    // Shared trips survive account deletion. Legacy schemas contain several
    // non-cascading user references, so move financial/activity ownership to
    // the surviving trip owner before deleting the user row.
    await client.query(
      `UPDATE budget_expenses AS expense
       SET paid_by = trip.owner_id
       FROM trips AS trip
       WHERE expense.trip_id = trip.id
         AND expense.paid_by = $1
         AND trip.owner_id <> $1`,
      [user.id],
    );
    await client.query(
      `UPDATE trip_bookings AS booking
       SET paid_by = trip.owner_id
       FROM trips AS trip
       WHERE booking.trip_id = trip.id
         AND booking.paid_by = $1
         AND trip.owner_id <> $1`,
      [user.id],
    );
    await client.query(
      `UPDATE trip_location_selections AS selection
       SET added_by = trip.owner_id
       FROM trips AS trip
       WHERE selection.trip_id = trip.id
         AND selection.added_by = $1
         AND trip.owner_id <> $1`,
      [user.id],
    );
    await client.query("UPDATE messages SET deleted_by = NULL WHERE deleted_by = $1", [user.id]);

    // Remove membership in every surviving trip, not only trips the user owned.
    await client.query("DELETE FROM trip_members WHERE user_id = $1", [user.id]);
    await client.query("DELETE FROM friendships WHERE user_id = $1 OR friend_id = $1", [user.id]);
    await client.query("DELETE FROM refresh_tokens WHERE user_id = $1", [user.id]);
    await client.query("DELETE FROM user_notifications WHERE user_id = $1", [user.id]);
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

function hasCorruptedDisplayName(value: unknown): boolean {
  if (typeof value !== "string") return true;
  const text = value.trim();
  if (!text) return true;
  return /^\?+(?:\s+\?+)*$/.test(text);
}

function requireOAuthService(req: Request, res: Response, next: NextFunction) {
  const supplied = req.header("x-service-token") ?? "";
  const expected = process.env.SERVICE_TOKEN ?? "";
  const left = Buffer.from(supplied);
  const right = Buffer.from(expected);
  if (!expected || left.length !== right.length || !timingSafeEqual(left, right)) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  next();
}

authRouter.post("/oauth", requireOAuthService, async (req, res) => {
  try {
    const parsed = oauthSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });
    const { provider, providerId, name, avatar } = parsed.data;
    const email = parsed.data.email.trim().toLowerCase();

    let user = await queryOne<UserRow>(
      "SELECT * FROM users WHERE oauth_provider = $1 AND oauth_id = $2",
      [provider, providerId]
    );

    if (!user) {
      const byEmail = await queryOne<UserRow>("SELECT * FROM users WHERE lower(email) = $1", [email]);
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
             profile_json, notifications_json, privacy_json, billing_json, security_json,
             profile_complete, onboarding_step,
             created_at, updated_at
           ) VALUES ($1, $2, '', $3, $4, true, $5, $6, $7::jsonb, $8::jsonb, $9::jsonb, $10::jsonb, $11::jsonb, false, 0, now(), now())`,
          [
            id,
            email,
            name,
            seedAvatar,
            provider,
            providerId,
            JSON.stringify(defaults.profile_json),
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

    if (hasCorruptedDisplayName(user.name)) {
      await query(
        `UPDATE users
         SET name = $1, avatar = COALESCE($2, avatar), updated_at = now()
         WHERE id = $3`,
        [name.trim(), avatar ?? null, user.id]
      );
      user = (await queryOne<UserRow>("SELECT * FROM users WHERE id = $1", [user.id])) ?? user;
    }

    const tokens = await issueTokens(user);
    res.json({ user: publicUser(user), ...tokens });
  } catch (err) {
    console.error("[auth] oauth failed", err);
    res.status(503).json({ error: "Auth service temporarily unavailable" });
  }
});
