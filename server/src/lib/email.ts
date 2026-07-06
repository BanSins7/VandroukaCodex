import "dotenv/config";

export function emailFromAddress(): string {
  if (process.env.EMAIL_FROM?.trim()) return process.env.EMAIL_FROM.trim();
  if (process.env.COMPANY_EMAIL?.trim()) return `Vandrouka <${process.env.COMPANY_EMAIL.trim()}>`;
  return "Vandrouka <noreply@vandrouka.by>";
}

export function emailReplyTo(): string | undefined {
  return process.env.SUPPORT_EMAIL?.trim() || process.env.COMPANY_EMAIL?.trim() || undefined;
}

export async function sendMail(opts: {
  to: string;
  subject: string;
  text: string;
  html?: string;
}): Promise<boolean> {
  if (!process.env.SMTP_HOST) {
    console.log(`[email] (no SMTP) to=${opts.to} subject="${opts.subject}"`);
    return false;
  }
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
      from: emailFromAddress(),
      replyTo: emailReplyTo(),
      to: opts.to,
      subject: opts.subject,
      text: opts.text,
      html: opts.html,
    });
    return true;
  } catch (err) {
    console.warn("[email] send failed:", err);
    return false;
  }
}
