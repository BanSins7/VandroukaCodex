import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { isEmailDeliveryConfigured, sendMail } from "../lib/email.js";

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
  if (!isEmailDeliveryConfigured()) {
    if (process.env.NODE_ENV === "production") {
      res.status(503).json({ error: "Почтовый сервис временно недоступен" });
      return;
    }
    console.log("[contact] (dev, no SMTP)", { name, email, subject, message: message.slice(0, 120) });
    res.json({ ok: true });
    return;
  }

  try {
    const support =
      process.env.SUPPORT_EMAIL ?? process.env.EMAIL_FROM ?? "support@beltripplanner.com";

    const sent = await sendMail({
      to: support,
      replyTo: email,
      subject: `[Форма обратной связи] ${subject}`,
      text: `Имя: ${name}\nEmail: ${email}\n\n${message}`,
    });
    if (!sent) throw new Error("SMTP delivery failed");

    res.json({ ok: true });
  } catch (err) {
    console.error("[contact] sendMail error:", err);
    res.status(500).json({ error: "Не удалось отправить сообщение. Попробуйте позже." });
  }
});
