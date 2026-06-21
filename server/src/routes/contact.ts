import { Router, Request, Response } from "express";
import { body, validationResult } from "express-validator";
import nodemailer from "nodemailer";

const router = Router();

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT ?? 587),
  secure: false,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

const SUPPORT_EMAIL = process.env.SUPPORT_EMAIL ?? process.env.EMAIL_FROM ?? "support@vandrouka.by";
const FROM = process.env.EMAIL_FROM ?? "Vandrouka <noreply@vandrouka.by>";

// POST /api/contact
router.post(
  "/",
  [
    body("name").trim().isLength({ min: 2, max: 80 }),
    body("email").isEmail().normalizeEmail(),
    body("subject").trim().isLength({ min: 2, max: 120 }),
    body("message").trim().isLength({ min: 10, max: 4000 }),
  ],
  async (req: Request, res: Response) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      res.status(400).json({ error: "Проверьте правильность заполнения формы" });
      return;
    }

    const { name, email, subject, message } = req.body as {
      name: string; email: string; subject: string; message: string;
    };

    try {
      await transporter.sendMail({
        from: FROM,
        to: SUPPORT_EMAIL,
        replyTo: email,
        subject: `[Форма обратной связи] ${subject}`,
        html: `
          <div style="font-family:Inter,sans-serif;max-width:600px;margin:0 auto;padding:32px 24px;background:#fcfcfd;border-radius:12px;border:1px solid #e6e8ec">
            <h2 style="font-size:18px;font-weight:700;color:#111418;margin:0 0 16px">Новое сообщение с сайта</h2>
            <table style="width:100%;border-collapse:collapse;margin:0 0 20px">
              <tr><td style="padding:6px 0;color:#6b7280;font-size:13px;width:80px">Имя:</td><td style="padding:6px 0;color:#111418;font-size:13px">${name}</td></tr>
              <tr><td style="padding:6px 0;color:#6b7280;font-size:13px">Email:</td><td style="padding:6px 0;font-size:13px"><a href="mailto:${email}" style="color:#0ea5e9">${email}</a></td></tr>
              <tr><td style="padding:6px 0;color:#6b7280;font-size:13px">Тема:</td><td style="padding:6px 0;color:#111418;font-size:13px">${subject}</td></tr>
            </table>
            <div style="padding:16px;background:#f6f7f9;border-radius:8px;border-left:3px solid #0ea5e9">
              <pre style="margin:0;white-space:pre-wrap;font-family:inherit;font-size:14px;color:#374151">${message}</pre>
            </div>
            <hr style="border:none;border-top:1px solid #e6e8ec;margin:24px 0">
            <p style="color:#9aa0a6;font-size:11px;margin:0">Сообщение отправлено через форму обратной связи на vandrouka.by</p>
          </div>
        `,
      });

      res.json({ ok: true });
    } catch (err) {
      console.error("[contact] sendMail error:", err);
      res.status(500).json({ error: "Не удалось отправить сообщение. Попробуйте позже." });
    }
  }
);

export default router;
