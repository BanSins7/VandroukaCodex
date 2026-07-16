import { randomBytes } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { google } from "googleapis";
import nodemailer, { type Transporter } from "nodemailer";

const DEFAULT_GMAIL_SENDER_EMAIL = "spotifayfree999@gmail.com";

export type SendEmailParams = {
  to: string;
  subject: string;
  text: string;
  html?: string;
  replyTo?: string;
};

export type EmailErrorCode =
  | "EMAIL_SEND_FAILED"
  | "EMAIL_CONFIGURATION_ERROR"
  | "INVALID_EMAIL_ADDRESS";

export class EmailServiceError extends Error {
  code: EmailErrorCode;
  cause?: unknown;

  constructor(code: EmailErrorCode, message: string, cause?: unknown) {
    super(message);
    this.name = "EmailServiceError";
    this.code = code;
    this.cause = cause;
  }
}

type GmailSettings = {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  redirectUri: string;
  senderEmail: string;
};

let gmailClient:
  | ReturnType<typeof google.gmail>
  | null = null;
let gmailClientSignature = "";
let smtpTransporter: Transporter | null = null;
let smtpTransporterSignature = "";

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
  return { apiKey: process.env.RESEND_API_KEY?.trim() ?? "" };
}

function smtpConfigured(): boolean {
  const { host, user, pass, authRequired } = smtpSettings();
  return Boolean(host && (!authRequired || (user && pass)));
}

function resendConfigured(): boolean {
  return Boolean(resendSettings().apiKey);
}

function gmailSettings(): GmailSettings {
  return {
    clientId: process.env.GOOGLE_CLIENT_ID?.trim() ?? "",
    clientSecret: process.env.GOOGLE_CLIENT_SECRET?.trim() ?? "",
    refreshToken: process.env.GOOGLE_REFRESH_TOKEN?.trim() ?? "",
    redirectUri: process.env.GOOGLE_REDIRECT_URI?.trim() ?? "",
    senderEmail: process.env.GMAIL_SENDER_EMAIL?.trim() || DEFAULT_GMAIL_SENDER_EMAIL,
  };
}

function gmailConfigured(settings = gmailSettings()): boolean {
  return Boolean(settings.clientId && settings.clientSecret && settings.refreshToken && settings.redirectUri);
}

function getSmtpTransporter(): Transporter {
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
  if (smtpTransporter && smtpTransporterSignature === signature) return smtpTransporter;

  smtpTransporter = nodemailer.createTransport({
    host: settings.host,
    port: settings.port,
    secure: settings.secure,
    requireTLS: !settings.secure && process.env.SMTP_REQUIRE_TLS !== "false",
    auth: settings.authRequired ? { user: settings.user, pass: settings.pass } : undefined,
    connectionTimeout: Number(process.env.SMTP_CONNECTION_TIMEOUT_MS ?? 10_000),
    greetingTimeout: Number(process.env.SMTP_GREETING_TIMEOUT_MS ?? 10_000),
    socketTimeout: Number(process.env.SMTP_SOCKET_TIMEOUT_MS ?? 20_000),
    tls: {
      servername: settings.host,
      minVersion: "TLSv1.2",
      rejectUnauthorized: process.env.SMTP_TLS_REJECT_UNAUTHORIZED !== "false",
    },
  });
  smtpTransporterSignature = signature;
  return smtpTransporter;
}

function assertGmailConfigured(settings: GmailSettings): void {
  if (!gmailConfigured(settings)) {
    throw new EmailServiceError(
      "EMAIL_CONFIGURATION_ERROR",
      "Gmail API email transport is not configured"
    );
  }
}

function hasHeaderInjection(value: string): boolean {
  return /[\r\n]/.test(value);
}

function assertEmailAddress(email: string): string {
  const normalized = email.trim().toLowerCase();
  if (
    !normalized ||
    hasHeaderInjection(normalized) ||
    normalized.length > 254 ||
    !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(normalized)
  ) {
    throw new EmailServiceError("INVALID_EMAIL_ADDRESS", "Invalid email address");
  }
  return normalized;
}

function assertHeaderValue(value: string, label: string): string {
  const normalized = value.trim();
  if (!normalized || hasHeaderInjection(normalized)) {
    throw new EmailServiceError("EMAIL_SEND_FAILED", `Invalid ${label} header`);
  }
  return normalized;
}

function encodeMimeWord(value: string): string {
  const normalized = assertHeaderValue(value, "encoded-word");
  return `=?UTF-8?B?${Buffer.from(normalized, "utf8").toString("base64")}?=`;
}

function senderHeader(senderEmail: string): string {
  return `${encodeMimeWord("Vandrouka")} <${assertEmailAddress(senderEmail)}>`;
}

function optionalEmailHeader(email: string | undefined): string | undefined {
  if (!email?.trim()) return undefined;
  return assertEmailAddress(email);
}

function encodeBase64Url(value: string): string {
  return Buffer.from(value, "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function buildMimeMessage(params: SendEmailParams, senderEmail: string): string {
  const to = assertEmailAddress(params.to);
  const subject = encodeMimeWord(params.subject);
  const replyTo = optionalEmailHeader(params.replyTo);
  const headers = [
    "MIME-Version: 1.0",
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${randomBytes(16).toString("hex")}@beltripplanner.com>`,
    `From: ${senderHeader(senderEmail)}`,
    `To: ${to}`,
    `Subject: ${subject}`,
    ...(replyTo ? [`Reply-To: ${replyTo}`] : []),
  ];

  if (!params.html) {
    return [
      ...headers,
      'Content-Type: text/plain; charset="UTF-8"',
      "Content-Transfer-Encoding: 8bit",
      "",
      params.text,
    ].join("\r\n");
  }

  const boundary = `vandrouka-${randomBytes(12).toString("hex")}`;
  return [
    ...headers,
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: 8bit",
    "",
    params.text,
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: 8bit",
    "",
    params.html,
    `--${boundary}--`,
    "",
  ].join("\r\n");
}

function getGmailClient(settings: GmailSettings) {
  const signature = JSON.stringify({
    clientId: settings.clientId,
    clientSecret: settings.clientSecret,
    refreshToken: settings.refreshToken,
    redirectUri: settings.redirectUri,
    senderEmail: settings.senderEmail,
  });
  if (gmailClient && gmailClientSignature === signature) return gmailClient;

  const oauth2Client = new google.auth.OAuth2(
    settings.clientId,
    settings.clientSecret,
    settings.redirectUri
  );
  oauth2Client.setCredentials({ refresh_token: settings.refreshToken });
  gmailClient = google.gmail({ version: "v1", auth: oauth2Client });
  gmailClientSignature = signature;
  return gmailClient;
}

function safeEmailError(error: unknown): string {
  if (error instanceof EmailServiceError) return `${error.code}: ${error.message}`;
  if (error instanceof Error) {
    const msg = error.message;
    // Hide credential-like strings from logs
    return msg.replace(/(?:password|pass|secret|key|token|api.?key)=[^\s&]+/gi, '$1=***');
  }
  return String(error);
}

async function verifyResend(): Promise<boolean> {
  try {
    const response = await fetch("https://api.resend.com/domains", {
      headers: { Authorization: `Bearer ${resendSettings().apiKey}` },
    });
    if (response.ok) return true;

    const details = await response.text();
    // Restricted send-only keys cannot list domains but remain valid for delivery.
    if (response.status === 401 && details.includes("restricted to only send emails")) return true;
    console.warn(`[email] Resend verification failed (${response.status}): ${details.slice(0, 300)}`);
    return false;
  } catch (error) {
    console.warn("[email] Resend verification failed:", safeEmailError(error));
    return false;
  }
}

async function sendWithSmtp(params: SendEmailParams): Promise<void> {
  const doSend = async () => {
    await getSmtpTransporter().sendMail({
      from: emailFromAddress(),
      replyTo: params.replyTo ?? emailReplyTo(),
      to: assertEmailAddress(params.to),
      subject: assertHeaderValue(params.subject, "subject"),
      text: params.text,
      html: params.html,
    });
  };

  // Retry once after transporter reset to recover from stale connections
  try {
    await doSend();
  } catch (error) {
    console.warn("[email] SMTP first attempt failed, resetting transporter:", safeEmailError(error));
    // Invalidate stale transporter so next call builds a fresh connection
    smtpTransporter = null;
    smtpTransporterSignature = "";
    const RETRY_DELAY_MS = Number(process.env.SMTP_RETRY_DELAY_MS ?? 1_000);
    await sleep(RETRY_DELAY_MS);
    await doSend();
  }
}

async function sendWithResend(params: SendEmailParams): Promise<void> {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${resendSettings().apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: emailFromAddress(),
      to: [assertEmailAddress(params.to)],
      subject: assertHeaderValue(params.subject, "subject"),
      text: params.text,
      html: params.html,
      reply_to: params.replyTo ?? emailReplyTo(),
    }),
  });
  if (!response.ok) {
    const details = (await response.text()).slice(0, 500);
    throw new Error(`Resend send failed (${response.status}): ${details}`);
  }
}

async function sendWithGmail(params: SendEmailParams): Promise<void> {
  const settings = gmailSettings();
  assertGmailConfigured(settings);

  const doSend = async () => {
    const raw = encodeBase64Url(buildMimeMessage(params, settings.senderEmail));
    await getGmailClient(settings).users.messages.send({
      userId: "me",
      requestBody: { raw },
    });
  };

  // Retry once after invalidating the cached client to recover from
  // stale OAuth tokens or transient Google API errors.
  try {
    await doSend();
  } catch (error) {
    console.warn("[email] Gmail API first attempt failed:", safeEmailError(error));
    // Log full Gmail error details when available
    if (error && typeof error === "object") {
      const err = error as Record<string, unknown>;
      if (err.code) console.warn("[email] Gmail API error code:", err.code);
      if (err.errors) console.warn("[email] Gmail API error details:", JSON.stringify(err.errors).slice(0, 500));
    }
    // Invalidate cached client so next attempt builds a fresh OAuth session
    gmailClient = null;
    gmailClientSignature = "";
    await sleep(1_000);
    await doSend();
  }
}

export function emailFromAddress(): string {
  if (process.env.EMAIL_FROM?.trim()) return process.env.EMAIL_FROM.trim();
  if (process.env.SMTP_FROM?.trim()) return process.env.SMTP_FROM.trim();
  const smtpUser = process.env.SMTP_USER?.trim();
  if (smtpUser?.includes("@")) return `Vandrouka <${smtpUser}>`;
  if (gmailConfigured()) return senderHeader(gmailSettings().senderEmail);
  return "Vandrouka <noreply@beltripplanner.com>";
}

export function emailReplyTo(): string | undefined {
  return process.env.SUPPORT_EMAIL?.trim() || process.env.COMPANY_EMAIL?.trim() || undefined;
}

export function emailSupportAddress(): string {
  return process.env.SUPPORT_EMAIL?.trim()
    || process.env.COMPANY_EMAIL?.trim()
    || process.env.SMTP_USER?.trim()
    || gmailSettings().senderEmail;
}

export function isEmailDeliveryConfigured(): boolean {
  return smtpConfigured() || resendConfigured() || gmailConfigured();
}

export function emailDeliveryStatus() {
  const { secure } = smtpSettings();
  const provider = smtpConfigured()
    ? "smtp"
    : resendConfigured()
      ? "resend"
      : gmailConfigured()
        ? "gmail"
        : "none";
  return {
    configured: isEmailDeliveryConfigured(),
    provider,
    senderConfigured: Boolean(
      process.env.EMAIL_FROM?.trim()
      || process.env.SMTP_FROM?.trim()
      || process.env.SMTP_USER?.trim()
      || (gmailConfigured() && gmailSettings().senderEmail)
    ),
    transportSecurity: provider === "smtp" ? (secure ? "implicit-tls" : "starttls") : "https",
  } as const;
}

export async function verifyEmailTransport(): Promise<boolean> {
  if (smtpConfigured()) {
    try {
      if (await getSmtpTransporter().verify()) return true;
    } catch (error) {
      console.warn("[email] SMTP verification failed:", safeEmailError(error));
    }
  }
  if (resendConfigured() && await verifyResend()) return true;
  if (!gmailConfigured()) return false;
  try {
    const settings = gmailSettings();
    const oauth2Client = new google.auth.OAuth2(settings.clientId, settings.clientSecret, settings.redirectUri);
    oauth2Client.setCredentials({ refresh_token: settings.refreshToken });
    return Boolean((await oauth2Client.getAccessToken()).token);
  } catch (error) {
    console.warn("[email] Gmail API verification failed:", safeEmailError(error));
    return false;
  }
}

export async function sendEmail(params: SendEmailParams): Promise<void> {
  assertEmailAddress(params.to);
  assertHeaderValue(params.subject, "subject");
  if (!isEmailDeliveryConfigured()) {
    throw new EmailServiceError("EMAIL_CONFIGURATION_ERROR", "Email transport is not configured");
  }

  const attempts: Array<[string, boolean, () => Promise<void>]> = [
    ["SMTP", smtpConfigured(), () => sendWithSmtp(params)],
    ["Resend", resendConfigured(), () => sendWithResend(params)],
    ["Gmail API", gmailConfigured(), () => sendWithGmail(params)],
  ];
  let lastError: unknown;
  for (const [provider, configured, send] of attempts) {
    if (!configured) continue;
    try {
      await send();
      const recipientDomain = params.to.split("@")[1] ?? "unknown";
      console.log(`[email] sent via ${provider} to ${recipientDomain}`);
      return;
    } catch (error) {
      lastError = error;
      console.warn(`[email] ${provider} send failed:`, safeEmailError(error));
    }
  }
  const recipientDomain = params.to.split("@")[1] ?? "unknown";
  console.error(`[email] ALL providers failed for ${recipientDomain}`, safeEmailError(lastError));
  throw new EmailServiceError("EMAIL_SEND_FAILED", "All configured email transports failed", lastError);
}

export async function sendMail(opts: SendEmailParams): Promise<boolean> {
  if (!isEmailDeliveryConfigured()) {
    console.warn("[email] SMTP, Resend, and Gmail API are not configured");
    return false;
  }

  try {
    await sendEmail({ ...opts, replyTo: opts.replyTo ?? emailReplyTo() });
    return true;
  } catch (error) {
    console.warn("[email] Email delivery failed:", safeEmailError(error));
    return false;
  }
}
