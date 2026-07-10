import "dotenv/config";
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
  return "Vandrouka <noreply@beltripplanner.com>";
}

export function emailReplyTo(): string | undefined {
  return process.env.SUPPORT_EMAIL?.trim() || process.env.COMPANY_EMAIL?.trim() || undefined;
}

export async function sendMail(opts: {
  to: string;
  subject: string;
  text: string;
  html?: string;
  replyTo?: string;
}): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    console.log(`[email] (no Resend API key) to=${opts.to} subject="${opts.subject}"`);
    return false;
  }
  try {
    const { error } = await getResend().emails.send({
      from: emailFromAddress(),
      replyTo: opts.replyTo ?? emailReplyTo(),
      to: opts.to,
      subject: opts.subject,
      text: opts.text,
      html: opts.html,
    });
    if (error) {
      console.warn("[email] Resend API error:", error);
      return false;
    }
    return true;
  } catch (err) {
    console.warn("[email] send failed:", err);
    return false;
  }
}
