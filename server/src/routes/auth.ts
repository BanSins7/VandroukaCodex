import { Router, Request, Response } from "express";
import { body } from "express-validator";
import bcrypt from "bcryptjs";
import { v4 as uuidv4 } from "uuid";
import { query, queryOne } from "../db/pool";
import {
  signAccessToken, signRefreshToken,
  saveRefreshToken, rotateRefreshToken, revokeAllTokens,
} from "../lib/jwt";
import { sendVerificationEmail, sendPasswordResetEmail } from "../lib/email";
import { validate } from "../middleware/validate";
import { requireAuth, AuthRequest } from "../middleware/auth";

const router = Router();

// ── POST /auth/register ───────────────────────────────────────────────────────
router.post(
  "/register",
  [
    body("email").isEmail().normalizeEmail(),
    body("password")
      .isLength({ min: 8 })
      .matches(/[A-Z]/).withMessage("Нужна заглавная буква")
      .matches(/[0-9]/).withMessage("Нужна цифра"),
    body("name").trim().isLength({ min: 1 }),
  ],
  validate,
  async (req: Request, res: Response) => {
    const { email, password, name } = req.body;

    const existing = await queryOne(
      "SELECT id FROM users WHERE email = $1",
      [email]
    );
    if (existing) {
      res.status(409).json({ error: "Пользователь с таким email уже существует" });
      return;
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const verifyToken = uuidv4();

    const [user] = await query<{ id: string; email: string; name: string }>(
      `INSERT INTO users (email, name, password_hash, verify_token)
       VALUES ($1, $2, $3, $4)
       RETURNING id, email, name`,
      [email, name, passwordHash, verifyToken]
    );

    // Отправляем письмо подтверждения
    try {
      await sendVerificationEmail(email, name, verifyToken);
    } catch (err) {
      console.error("[email] Failed to send verification:", err);
    }

    const accessToken = signAccessToken({ sub: user.id, email: user.email });
    const refreshToken = signRefreshToken({ sub: user.id, email: user.email });
    await saveRefreshToken(user.id, refreshToken);

    res.status(201).json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        isVerified: false,
        avatar: `https://api.dicebear.com/7.x/avataaars/svg?seed=${email}`,
      },
      accessToken,
      refreshToken,
    });
  }
);

// ── POST /auth/login ──────────────────────────────────────────────────────────
router.post(
  "/login",
  [
    body("email").isEmail().normalizeEmail(),
    body("password").notEmpty(),
  ],
  validate,
  async (req: Request, res: Response) => {
    const { email, password } = req.body;

    const user = await queryOne<{
      id: string; email: string; name: string;
      password_hash: string; is_verified: boolean; avatar: string | null;
      is_banned: boolean; ban_reason: string | null;
    }>(
      "SELECT id, email, name, password_hash, is_verified, avatar, is_banned, ban_reason FROM users WHERE email = $1",
      [email]
    );

    if (!user) {
      res.status(401).json({ error: "Неверный email или пароль" });
      return;
    }

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      res.status(401).json({ error: "Неверный email или пароль" });
      return;
    }

    if (user.is_banned) {
      res.status(403).json({ error: "Аккаунт заблокирован", reason: user.ban_reason ?? undefined });
      return;
    }

    const accessToken = signAccessToken({ sub: user.id, email: user.email });
    const refreshToken = signRefreshToken({ sub: user.id, email: user.email });
    await saveRefreshToken(user.id, refreshToken);

    res.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        isVerified: user.is_verified,
        avatar: user.avatar ?? `https://api.dicebear.com/7.x/avataaars/svg?seed=${email}`,
      },
      accessToken,
      refreshToken,
    });
  }
);

// ── POST /auth/refresh ────────────────────────────────────────────────────────
router.post("/refresh", async (req: Request, res: Response) => {
  const { refreshToken } = req.body;
  if (!refreshToken) {
    res.status(400).json({ error: "refreshToken required" });
    return;
  }

  const data = await rotateRefreshToken(refreshToken);
  if (!data) {
    res.status(401).json({ error: "Invalid or expired refresh token" });
    return;
  }

  const newAccess = signAccessToken({ sub: data.userId, email: data.email });
  const newRefresh = signRefreshToken({ sub: data.userId, email: data.email });
  await saveRefreshToken(data.userId, newRefresh);

  res.json({ accessToken: newAccess, refreshToken: newRefresh });
});

// ── POST /auth/logout ─────────────────────────────────────────────────────────
router.post("/logout", requireAuth, async (req: AuthRequest, res: Response) => {
  await revokeAllTokens(req.user!.sub);
  res.json({ ok: true });
});

// ── GET /auth/me ──────────────────────────────────────────────────────────────
router.get("/me", requireAuth, async (req: AuthRequest, res: Response) => {
  const user = await queryOne<{
    id: string; email: string; name: string; is_verified: boolean; avatar: string | null;
  }>(
    "SELECT id, email, name, is_verified, avatar FROM users WHERE id = $1",
    [req.user!.sub]
  );
  if (!user) {
    res.status(404).json({ error: "User not found" });
    return;
  }
  res.json({
    id: user.id,
    email: user.email,
    name: user.name,
    isVerified: user.is_verified,
    avatar: user.avatar ?? `https://api.dicebear.com/7.x/avataaars/svg?seed=${user.email}`,
  });
});

// ── PATCH /auth/profile ───────────────────────────────────────────────────────
router.patch(
  "/profile",
  requireAuth,
  [body("name").optional().trim().isLength({ min: 1 })],
  validate,
  async (req: AuthRequest, res: Response) => {
    const { name, avatar } = req.body;
    const user = await queryOne<{ id: string; email: string; name: string; avatar: string | null }>(
      `UPDATE users SET name = COALESCE($1, name), avatar = COALESCE($2, avatar), updated_at = NOW()
       WHERE id = $3
       RETURNING id, email, name, avatar`,
      [name ?? null, avatar ?? null, req.user!.sub]
    );
    res.json(user);
  }
);

// ── POST /auth/resend-verification ───────────────────────────────────────────
router.post("/resend-verification", requireAuth, async (req: AuthRequest, res: Response) => {
  const userId = req.user!.sub;
  const user = await queryOne<{ email: string; name: string; is_verified: boolean }>(
    "SELECT email, name, is_verified FROM users WHERE id = $1",
    [userId]
  );
  if (!user) {
    res.status(404).json({ error: "Пользователь не найден" });
    return;
  }
  if (user.is_verified) {
    res.json({ ok: true, message: "Email уже подтверждён" });
    return;
  }
  const verifyToken = uuidv4();
  await query("UPDATE users SET verify_token = $1 WHERE id = $2", [verifyToken, userId]);
  try {
    await sendVerificationEmail(user.email, user.name, verifyToken);
  } catch (err) {
    console.error("[email] resend-verification:", err);
    res.status(500).json({ error: "Не удалось отправить письмо" });
    return;
  }
  res.json({ ok: true });
});

// ── GET /auth/verify-email ────────────────────────────────────────────────────
router.get("/verify-email", async (req: Request, res: Response) => {
  const { token } = req.query;
  if (!token) {
    res.status(400).json({ error: "Token required" });
    return;
  }

  const user = await queryOne<{ id: string }>(
    "SELECT id FROM users WHERE verify_token = $1",
    [token]
  );
  if (!user) {
    res.status(400).json({ error: "Invalid or expired token" });
    return;
  }

  await query(
    "UPDATE users SET is_verified = TRUE, verify_token = NULL WHERE id = $1",
    [user.id]
  );
  res.json({ ok: true, message: "Email подтверждён" });
});

// ── POST /auth/forgot-password ────────────────────────────────────────────────
router.post(
  "/forgot-password",
  [body("email").isEmail().normalizeEmail()],
  validate,
  async (req: Request, res: Response) => {
    const { email } = req.body;

    const user = await queryOne<{ id: string; name: string }>(
      "SELECT id, name FROM users WHERE email = $1",
      [email]
    );

    // Всегда отвечаем успехом — не раскрываем существование email
    if (user) {
      const token = uuidv4();
      const expires = new Date(Date.now() + 60 * 60 * 1000); // 1 час
      await query(
        "UPDATE users SET reset_token = $1, reset_expires = $2 WHERE id = $3",
        [token, expires, user.id]
      );
      try {
        await sendPasswordResetEmail(email, user.name, token);
      } catch (err) {
        console.error("[email] Failed to send reset:", err);
      }
    }

    res.json({ ok: true, message: "Если аккаунт существует — письмо отправлено" });
  }
);

// ── POST /auth/reset-password ─────────────────────────────────────────────────
router.post(
  "/reset-password",
  [
    body("token").notEmpty(),
    body("password")
      .isLength({ min: 8 })
      .matches(/[A-Z]/)
      .matches(/[0-9]/),
  ],
  validate,
  async (req: Request, res: Response) => {
    const { token, password } = req.body;

    const user = await queryOne<{ id: string; reset_expires: Date }>(
      "SELECT id, reset_expires FROM users WHERE reset_token = $1",
      [token]
    );

    if (!user || new Date() > user.reset_expires) {
      res.status(400).json({ error: "Ссылка недействительна или истекла" });
      return;
    }

    const passwordHash = await bcrypt.hash(password, 12);
    await query(
      "UPDATE users SET password_hash = $1, reset_token = NULL, reset_expires = NULL WHERE id = $2",
      [passwordHash, user.id]
    );

    // Отзываем все refresh токены
    await revokeAllTokens(user.id);

    res.json({ ok: true, message: "Пароль изменён" });
  }
);

// ── DELETE /auth/me ───────────────────────────────────────────────────────────
router.delete(
  "/me",
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const userId = req.user!.sub;
    await revokeAllTokens(userId);
    await query("DELETE FROM users WHERE id = $1", [userId]);
    res.json({ ok: true, message: "Аккаунт удалён" });
  }
);

// ── POST /auth/change-password (авторизованный) ───────────────────────────────
router.post(
  "/change-password",
  requireAuth,
  [
    body("currentPassword").notEmpty(),
    body("newPassword")
      .isLength({ min: 8 })
      .matches(/[A-Z]/)
      .matches(/[0-9]/),
  ],
  validate,
  async (req: AuthRequest, res: Response) => {
    const { currentPassword, newPassword } = req.body;

    const user = await queryOne<{ id: string; password_hash: string }>(
      "SELECT id, password_hash FROM users WHERE id = $1",
      [req.user!.sub]
    );

    if (!user) {
      res.status(404).json({ error: "Пользователь не найден" });
      return;
    }

    const valid = await bcrypt.compare(currentPassword, user.password_hash);
    if (!valid) {
      res.status(400).json({ error: "Неверный текущий пароль" });
      return;
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);
    await query(
      "UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2",
      [passwordHash, user.id]
    );

    res.json({ ok: true, message: "Пароль изменён" });
  }
);

export default router;

// ── POST /auth/oauth ──────────────────────────────────────────────────────────
// Called by the Next.js Auth.js callback to exchange an OAuth identity for
// Vandrouka JWT tokens. Creates the user if they don't exist yet.
const oauthRouter = Router();

oauthRouter.post(
  "/oauth",
  [
    body("provider").isIn(["google", "apple", "telegram"]),
    body("providerId").notEmpty(),
    body("email").isEmail().normalizeEmail(),
    body("name").trim().isLength({ min: 1 }),
  ],
  validate,
  async (req: Request, res: Response) => {
    const { provider, providerId, email, name, avatar } = req.body as {
      provider: string;
      providerId: string;
      email: string;
      name: string;
      avatar?: string;
    };

    // Find by OAuth identity first, then fall back to email
    let user = await queryOne<{ id: string; email: string; name: string; avatar: string | null; is_banned: boolean; ban_reason: string | null }>(
      "SELECT id, email, name, avatar, is_banned, ban_reason FROM users WHERE oauth_provider = $1 AND oauth_id = $2",
      [provider, providerId]
    );

    if (!user) {
      // Check if email already exists (user registered with password before)
      const byEmail = await queryOne<{ id: string; email: string; name: string; avatar: string | null; is_banned: boolean; ban_reason: string | null }>(
        "SELECT id, email, name, avatar, is_banned, ban_reason FROM users WHERE email = $1",
        [email]
      );

      if (byEmail) {
        // Link OAuth identity to existing account
        await query(
          "UPDATE users SET oauth_provider = $1, oauth_id = $2, is_verified = TRUE, updated_at = NOW() WHERE id = $3",
          [provider, providerId, byEmail.id]
        );
        user = byEmail;
      } else {
        // Create new user — no password needed for OAuth accounts
        const [created] = await query<{ id: string; email: string; name: string; avatar: string | null; is_banned: boolean; ban_reason: string | null }>(
          `INSERT INTO users (email, name, avatar, oauth_provider, oauth_id, is_verified)
           VALUES ($1, $2, $3, $4, $5, TRUE)
           RETURNING id, email, name, avatar, is_banned, ban_reason`,
          [email, name, avatar ?? null, provider, providerId]
        );
        user = created;
      }
    }

    if (user.is_banned) {
      res.status(403).json({ error: "Аккаунт заблокирован", reason: user.ban_reason ?? undefined });
      return;
    }

    const accessToken = signAccessToken({ sub: user.id, email: user.email });
    const refreshToken = signRefreshToken({ sub: user.id, email: user.email });
    await saveRefreshToken(user.id, refreshToken);

    res.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        isVerified: true,
        avatar: user.avatar ?? `https://api.dicebear.com/7.x/avataaars/svg?seed=${user.email}`,
      },
      accessToken,
      refreshToken,
    });
  }
);

export { oauthRouter };
