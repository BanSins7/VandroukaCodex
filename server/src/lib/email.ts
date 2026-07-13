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

function resendSettings() {
  return {
    apiKey: process.env.RESEND_API_KEY?.trim() ?? "",
  };
}

function smtpConfigured(): boolean {
  const { host, user, pass, authRequired } = smtpSettings();
  return Boolean(host && (!authRequired || (user && pass)));
}

function resendConfigured(): boolean {
  return Boolean(resendSettings().apiKey);
}

async function verifyResend(): Promise<boolean> {
  try {
    const response = await fetch("https://api.resend.com/domains", {
      headers: { Authorization: `Bearer ${resendSettings().apiKey}` },
    });
    if (response.ok) return true;

    // Send-only keys cannot list domains, but remain valid for email delivery.
    const details = await response.text();
    if (response.status === 401 && details.includes("restricted to only send emails")) {
      return true;
    }
    console.warn(`[email] Resend verification failed (${response.status}): ${details.slice(0, 300)}`);
    return false;
  } catch (error) {
    console.warn("[email] Resend verification failed:", error instanceof Error ? error.message : error);
    return false;
  }
}

async function sendWithResend(opts: {
  to: string;
  subject: string;
  text: string;
  html?: string;
  replyTo?: string;
}): Promise<boolean> {
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendSettings().apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: emailFromAddress(),
        to: [opts.to],
        subject: opts.subject,
        text: opts.text,
        html: opts.html,
        reply_to: opts.replyTo ?? emailReplyTo(),
      }),
    });
    if (response.ok) return true;
    const details = (await response.text()).slice(0, 500);
    console.warn(`[email] Resend send failed (${response.status}): ${details}`);
    return false;
  } catch (error) {
    console.warn("[email] Resend send failed:", error instanceof Error ? error.message : error);
    return false;
  }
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
  return smtpConfigured() || resendConfigured();
}

export function emailDeliveryStatus() {
  const { secure } = smtpSettings();
  const provider = smtpConfigured() ? "smtp" : resendConfigured() ? "resend" : "none";
  return {
    configured: isEmailDeliveryConfigured(),
    provider,
    senderConfigured: Boolean(
      process.env.EMAIL_FROM?.trim() ||
      process.env.SMTP_FROM?.trim() ||
      process.env.SMTP_USER?.trim()
    ),
    transportSecurity: provider === "resend" ? "https" : secure ? "implicit-tls" : "starttls",
  } as const;
}

export async function verifyEmailTransport(): Promise<boolean> {
  if (!isEmailDeliveryConfigured()) return false;
  if (smtpConfigured()) {
    try {
      if (await getTransporter().verify()) return true;
    } catch (error) {
      console.warn("[email] SMTP verification failed:", error instanceof Error ? error.message : error);
    }
  }
  return resendConfigured() ? verifyResend() : false;
}

export async function sendMail(opts: {
  to: string;
  subject: string;
  text: string;
  html?: string;
  replyTo?: string;
}): Promise<boolean> {
  if (!isEmailDeliveryConfigured()) {
    console.warn("[email] SMTP and Resend are not configured");
    return false;
  }

  if (smtpConfigured()) {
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
    }
  }

  return resendConfigured() ? sendWithResend(opts) : false;
}
