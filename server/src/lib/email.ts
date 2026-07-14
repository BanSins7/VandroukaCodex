import { randomBytes } from "node:crypto";
import { google } from "googleapis";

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
  if (error instanceof Error) return error.message;
  return String(error);
}

export function emailFromAddress(): string {
  return senderHeader(gmailSettings().senderEmail);
}

export function emailReplyTo(): string | undefined {
  return process.env.SUPPORT_EMAIL?.trim() || process.env.COMPANY_EMAIL?.trim() || undefined;
}

export function emailSupportAddress(): string {
  return process.env.SUPPORT_EMAIL?.trim() || gmailSettings().senderEmail;
}

export function isEmailDeliveryConfigured(): boolean {
  return gmailConfigured();
}

export function emailDeliveryStatus() {
  const settings = gmailSettings();
  return {
    configured: gmailConfigured(settings),
    provider: gmailConfigured(settings) ? "gmail" : "none",
    senderConfigured: Boolean(settings.senderEmail),
    transportSecurity: "https",
  } as const;
}

export async function verifyEmailTransport(): Promise<boolean> {
  const settings = gmailSettings();
  if (!gmailConfigured(settings)) return false;
  try {
    const oauth2Client = new google.auth.OAuth2(
      settings.clientId,
      settings.clientSecret,
      settings.redirectUri
    );
    oauth2Client.setCredentials({ refresh_token: settings.refreshToken });
    const token = await oauth2Client.getAccessToken();
    if (!token.token) return false;
    return true;
  } catch (error) {
    console.warn("[email] Gmail API verification failed:", safeEmailError(error));
    return false;
  }
}

export async function sendEmail(params: SendEmailParams): Promise<void> {
  const settings = gmailSettings();
  assertGmailConfigured(settings);

  try {
    const raw = encodeBase64Url(buildMimeMessage(params, settings.senderEmail));
    await getGmailClient(settings).users.messages.send({
      userId: "me",
      requestBody: { raw },
    });
  } catch (error) {
    if (error instanceof EmailServiceError) throw error;
    throw new EmailServiceError("EMAIL_SEND_FAILED", "Failed to send email via Gmail API", error);
  }
}

export async function sendMail(opts: SendEmailParams): Promise<boolean> {
  if (!isEmailDeliveryConfigured()) {
    console.warn("[email] Gmail API email transport is not configured");
    return false;
  }

  try {
    await sendEmail({ ...opts, replyTo: opts.replyTo ?? emailReplyTo() });
    return true;
  } catch (error) {
    console.warn("[email] Gmail API send failed:", safeEmailError(error));
    return false;
  }
}
