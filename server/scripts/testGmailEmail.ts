import assert from "node:assert/strict";
import "../src/env.js";

const gmailEnvNames = [
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "GOOGLE_REFRESH_TOKEN",
  "GOOGLE_REDIRECT_URI",
  "GMAIL_SENDER_EMAIL",
] as const;

const originalEnv = new Map<string, string | undefined>(
  gmailEnvNames.map((name) => [name, process.env[name]])
);

function clearGmailEnv() {
  for (const name of gmailEnvNames) delete process.env[name];
}

function restoreGmailEnv() {
  for (const [name, value] of originalEnv) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
}

clearGmailEnv();

const {
  emailDeliveryStatus,
  sendEmail,
  sendMail,
  verifyEmailTransport,
} = await import("../src/lib/email.js");

assert.equal(emailDeliveryStatus().provider, "none");
assert.equal(emailDeliveryStatus().configured, false);
assert.equal(await verifyEmailTransport(), false);

process.env.GOOGLE_CLIENT_ID = "qa-client-id";
process.env.GOOGLE_CLIENT_SECRET = "qa-client-secret";
process.env.GOOGLE_REFRESH_TOKEN = "qa-refresh-token";
process.env.GOOGLE_REDIRECT_URI = "http://localhost/oauth2callback";
process.env.GMAIL_SENDER_EMAIL = "spotifayfree999@gmail.com";

await assert.rejects(
  sendEmail({
    to: "bad\r\nbcc@example.test",
    subject: "Gmail API transport QA",
    text: "verification message",
  }),
  (error: unknown) =>
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "INVALID_EMAIL_ADDRESS"
);

restoreGmailEnv();

const testEmail = process.env.GMAIL_TEST_EMAIL?.trim();
if (testEmail) {
  assert.equal(emailDeliveryStatus().provider, "gmail");
  assert.equal(await verifyEmailTransport(), true);
  assert.equal(
    await sendMail({
      to: testEmail,
      subject: "Gmail API transport QA",
      text: "verification message",
      html: "<p>verification message</p>",
    }),
    true
  );
  console.log("Gmail API transport QA sent test email");
} else {
  console.log("Gmail API transport QA passed without live send; set GMAIL_TEST_EMAIL to send a real email");
}
