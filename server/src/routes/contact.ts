import { Router, type Request, type Response } from "express";
import { z } from "zod";

export const contactRouter = Router();

const contactSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().email(),
  subject: z.string().trim().min(2).max(120),
  message: z.string().trim().min(10).max(4000),
});

contactRouter.post("/", async (req: Request, res: Response) => {
  const parsed = contactSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Проверьте правильность заполнения формы" });
    return;
  }

  const { name, email, subject, message } = parsed.data;
  const hasSmtp = Boolean(process.env.SMTP_HOST && process.env.SMTP_USER);

  if (!hasSmtp) {
    console.log("[contact] (dev, no SMTP)", { name, email, subject, message: message.slice(0, 120) });
    res.json({ ok: true });
    return;
  }

  try {
    const nodemailer = await import("nodemailer");
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT ?? 587),
      secure: false,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });

    const support =
      process.env.SUPPORT_EMAIL ?? process.env.EMAIL_FROM ?? "support@vandrouka.by";
    const from = process.env.EMAIL_FROM ?? "Vandrouka <noreply@vandrouka.by>";

    await transporter.sendMail({
      from,
      to: support,
      replyTo: email,
      subject: `[Форма обратной связи] ${subject}`,
      text: `Имя: ${name}\nEmail: ${email}\n\n${message}`,
    });

    res.json({ ok: true });
  } catch (err) {
    console.error("[contact] sendMail error:", err);
    res.status(500).json({ error: "Не удалось отправить сообщение. Попробуйте позже." });
  }
});
