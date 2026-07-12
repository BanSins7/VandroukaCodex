import "dotenv/config";
import nodemailer from "nodemailer";
import { Resend } from "resend";

let _resend: Resend | null = null;

function getResend(): Resend {
  if (!_resend) {
    _resend = new Resend(process.env.RESEND_API_KEY!.trim());
  }
  return _resend;
}

export function emailFromAddress(): string {
  if (process.env.EMAIL_FROM?.trim()) return process.env.EMAIL_FROM.trim();
  if (process.env.RESEND_FROM?.trim()) return process.env.RESEND_FROM.trim();
  if (process.env.RESEND_FROM_EMAIL?.trim()) return `Vandrouka <${process.env.RESEND_FROM_EMAIL.trim()}>`;
  return "Vandrouka <noreply@beltripplanner.com>";
}

export function emailReplyTo(): string | undefined {
  return process.env.SUPPORT_EMAIL?.trim() || process.env.COMPANY_EMAIL?.trim() || undefined;
}

export function isEmailDeliveryConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim() || process.env.SMTP_HOST?.trim());
}

export function emailDeliveryStatus() {
  return {
    configured: isEmailDeliveryConfigured(),
    provider: process.env.RESEND_API_KEY?.trim() ? "resend" : process.env.SMTP_HOST?.trim() ? "smtp" : "none",
    senderConfigured: Boolean(
      process.env.EMAIL_FROM?.trim() ||
      process.env.RESEND_FROM?.trim() ||
      process.env.RESEND_FROM_EMAIL?.trim()
    ),
  } as const;
}

export async function sendMail(opts: {
  to: string;
  subject: string;
  text: string;
  html?: string;
  replyTo?: string;
}): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (apiKey) {
    try {
      const { error } = await getResend().emails.send({
        from: emailFromAddress(),
        replyTo: opts.replyTo ?? emailReplyTo(),
        to: opts.to,
        subject: opts.subject,
        text: opts.text,
        html: opts.html,
      });
      if (!error) return true;
      console.warn("[email] Resend API error, trying SMTP fallback:", error);
    } catch (err) {
      console.warn("[email] Resend send failed, trying SMTP fallback:", err);
    }
  }

  const smtpHost = process.env.SMTP_HOST?.trim();
  if (!smtpHost) {
    console.warn(`[email] no configured provider for to=${opts.to} subject="${opts.subject}"`);
    return false;
  }

  try {
    const smtpPort = Number(process.env.SMTP_PORT ?? 587);
    const transporter = nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: process.env.SMTP_SECURE === "true" || smtpPort === 465,
      auth: process.env.SMTP_USER?.trim()
        ? { user: process.env.SMTP_USER.trim(), pass: process.env.SMTP_PASS }
        : undefined,
    });
    await transporter.sendMail({
      from: emailFromAddress(),
      replyTo: opts.replyTo ?? emailReplyTo(),
      to: opts.to,
      subject: opts.subject,
      text: opts.text,
      html: opts.html,
    });
    return true;
  } catch (err) {
    console.warn("[email] SMTP send failed:", err);
    return false;
  }
}
