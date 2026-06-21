import nodemailer from "nodemailer";
import dotenv from "dotenv";

dotenv.config();

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT ?? 587),
  secure: false,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

const FROM = process.env.EMAIL_FROM ?? "Vandrouka <noreply@vandrouka.by>";
const FRONTEND = process.env.FRONTEND_URL ?? "http://localhost:3000";

// ── Verify email ──────────────────────────────────────────────────────────────

export async function sendVerificationEmail(
  to: string,
  name: string,
  token: string
): Promise<void> {
  const link = `${FRONTEND}/verify-email?token=${token}`;
  await transporter.sendMail({
    from: FROM,
    to,
    subject: "Подтвердите email — Vandrouka",
    html: `
      <div style="font-family:Inter,sans-serif;max-width:520px;margin:0 auto;padding:32px 24px;background:#fcfcfd;border-radius:12px;border:1px solid #e6e8ec">
        <h1 style="font-size:22px;font-weight:700;color:#111418;margin:0 0 8px">Привет, ${name}! 👋</h1>
        <p style="color:#4b5563;font-size:15px;line-height:1.6;margin:0 0 24px">
          Подтвердите ваш email, чтобы начать планировать путешествия по Беларуси с AI-гидом.
        </p>
        <a href="${link}" style="display:inline-block;padding:12px 28px;background:#0ea5e9;color:#fff;border-radius:8px;font-weight:600;font-size:15px;text-decoration:none">
          Подтвердить email
        </a>
        <p style="color:#9aa0a6;font-size:12px;margin:24px 0 0">
          Ссылка действительна 24 часа. Если вы не регистрировались — просто проигнорируйте это письмо.
        </p>
        <hr style="border:none;border-top:1px solid #e6e8ec;margin:24px 0">
        <p style="color:#9aa0a6;font-size:11px;margin:0">© 2026 Vandrouka · TIC Belarus</p>
      </div>
    `,
  });
}

// ── Reset password ────────────────────────────────────────────────────────────

export async function sendPasswordResetEmail(
  to: string,
  name: string,
  token: string
): Promise<void> {
  const link = `${FRONTEND}/reset-password?token=${token}`;
  await transporter.sendMail({
    from: FROM,
    to,
    subject: "Сброс пароля — Vandrouka",
    html: `
      <div style="font-family:Inter,sans-serif;max-width:520px;margin:0 auto;padding:32px 24px;background:#fcfcfd;border-radius:12px;border:1px solid #e6e8ec">
        <h1 style="font-size:22px;font-weight:700;color:#111418;margin:0 0 8px">Сброс пароля</h1>
        <p style="color:#4b5563;font-size:15px;line-height:1.6;margin:0 0 24px">
          Привет, ${name}! Мы получили запрос на сброс пароля для вашего аккаунта.
        </p>
        <a href="${link}" style="display:inline-block;padding:12px 28px;background:#0ea5e9;color:#fff;border-radius:8px;font-weight:600;font-size:15px;text-decoration:none">
          Создать новый пароль
        </a>
        <p style="color:#9aa0a6;font-size:12px;margin:24px 0 0">
          Ссылка действительна 1 час. Если вы не запрашивали сброс — просто проигнорируйте это письмо.
        </p>
        <hr style="border:none;border-top:1px solid #e6e8ec;margin:24px 0">
        <p style="color:#9aa0a6;font-size:11px;margin:0">© 2026 Vandrouka · TIC Belarus</p>
      </div>
    `,
  });
}

// ── Trip invite ───────────────────────────────────────────────────────────────

export async function sendTripInviteEmail(
  to: string,
  inviterName: string,
  tripName: string,
  token: string
): Promise<void> {
  const link = `${FRONTEND}/join?token=${token}`;
  await transporter.sendMail({
    from: FROM,
    to,
    subject: `${inviterName} приглашает вас в поездку — Vandrouka`,
    html: `
      <div style="font-family:Inter,sans-serif;max-width:520px;margin:0 auto;padding:32px 24px;background:#fcfcfd;border-radius:12px;border:1px solid #e6e8ec">
        <h1 style="font-size:22px;font-weight:700;color:#111418;margin:0 0 8px">Приглашение в поездку 🗺️</h1>
        <p style="color:#4b5563;font-size:15px;line-height:1.6;margin:0 0 8px">
          <strong>${inviterName}</strong> приглашает вас присоединиться к поездке:
        </p>
        <div style="padding:16px;background:#f6f7f9;border-radius:8px;margin:0 0 24px">
          <strong style="font-size:16px;color:#111418">${tripName}</strong>
        </div>
        <a href="${link}" style="display:inline-block;padding:12px 28px;background:#0ea5e9;color:#fff;border-radius:8px;font-weight:600;font-size:15px;text-decoration:none">
          Принять приглашение
        </a>
        <p style="color:#9aa0a6;font-size:12px;margin:24px 0 0">
          Приглашение действительно 7 дней.
        </p>
        <hr style="border:none;border-top:1px solid #e6e8ec;margin:24px 0">
        <p style="color:#9aa0a6;font-size:11px;margin:0">© 2026 Vandrouka · TIC Belarus</p>
      </div>
    `,
  });
}
