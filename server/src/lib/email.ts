import nodemailer, { type Transporter } from "nodemailer";

let transporter: Transporter | null = null;
let transporterSignature = "";

function smtpSettings() {
  const host = process.env.SMTP_HOST?.trim() ?? "";
  const port = Number(process.env.SMTP_PORT ?? 587);
  const secure = process.env.SMTP_SECURE === "true" || port === 465;
  const user = process.env.SMTP_USER?.trim() ?? "";
  const pass = process.env.SMTP_PASS ?? "";
  const authRequired = process.env.SMTP_AUTH_REQUIRED !== "false";
  return { host, port, secure, user, pass, authRequired };
}

function getTransporter(): Transporter {
  const settings = smtpSettings();
  if (!settings.host) throw new Error("SMTP_HOST is required");
  if (settings.authRequired && (!settings.user || !settings.pass)) {
    throw new Error("SMTP_USER and SMTP_PASS are required");
  }

  const signature = JSON.stringify({
    host: settings.host,
    port: settings.port,
    secure: settings.secure,
    user: settings.user,
    authRequired: settings.authRequired,
  });
  if (transporter && transporterSignature === signature) return transporter;

  transporter = nodemailer.createTransport({
    host: settings.host,
    port: settings.port,
    secure: settings.secure,
    requireTLS: !settings.secure && process.env.SMTP_REQUIRE_TLS !== "false",
    auth: settings.authRequired
      ? { user: settings.user, pass: settings.pass }
      : undefined,
    connectionTimeout: Number(process.env.SMTP_CONNECTION_TIMEOUT_MS ?? 10_000),
    greetingTimeout: Number(process.env.SMTP_GREETING_TIMEOUT_MS ?? 10_000),
    socketTimeout: Number(process.env.SMTP_SOCKET_TIMEOUT_MS ?? 20_000),
    tls: {
      servername: settings.host,
      minVersion: "TLSv1.2",
      rejectUnauthorized: process.env.SMTP_TLS_REJECT_UNAUTHORIZED !== "false",
    },
  });
  transporterSignature = signature;
  return transporter;
}

export function emailFromAddress(): string {
  if (process.env.EMAIL_FROM?.trim()) return process.env.EMAIL_FROM.trim();
  if (process.env.SMTP_FROM?.trim()) return process.env.SMTP_FROM.trim();
  const user = process.env.SMTP_USER?.trim();
  return user?.includes("@") ? `Vandrouka <${user}>` : "Vandrouka <noreply@beltripplanner.com>";
}

export function emailReplyTo(): string | undefined {
  return process.env.SUPPORT_EMAIL?.trim() || process.env.COMPANY_EMAIL?.trim() || undefined;
}

export function isEmailDeliveryConfigured(): boolean {
  const { host, user, pass, authRequired } = smtpSettings();
  return Boolean(host && (!authRequired || (user && pass)));
}

export function emailDeliveryStatus() {
  const { secure } = smtpSettings();
  return {
    configured: isEmailDeliveryConfigured(),
    provider: isEmailDeliveryConfigured() ? "smtp" : "none",
    senderConfigured: Boolean(
      process.env.EMAIL_FROM?.trim() ||
      process.env.SMTP_FROM?.trim() ||
      process.env.SMTP_USER?.trim()
    ),
    transportSecurity: secure ? "implicit-tls" : "starttls",
  } as const;
}

export async function verifyEmailTransport(): Promise<boolean> {
  if (!isEmailDeliveryConfigured()) return false;
  try {
    return await getTransporter().verify();
  } catch (error) {
    console.warn("[email] SMTP verification failed:", error instanceof Error ? error.message : error);
    return false;
  }
}

export async function sendMail(opts: {
  to: string;
  subject: string;
  text: string;
  html?: string;
  replyTo?: string;
}): Promise<boolean> {
  if (!isEmailDeliveryConfigured()) {
    console.warn("[email] SMTP is not configured");
    return false;
  }

  try {
    await getTransporter().sendMail({
      from: emailFromAddress(),
      replyTo: opts.replyTo ?? emailReplyTo(),
      to: opts.to,
      subject: opts.subject,
      text: opts.text,
      html: opts.html,
    });
    return true;
  } catch (error) {
    console.warn("[email] SMTP send failed:", error instanceof Error ? error.message : error);
    return false;
  }
}
