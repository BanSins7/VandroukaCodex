import assert from "node:assert/strict";
import net from "node:net";
import "../src/env.js";

const transportEnvNames = [
  "SMTP_HOST",
  "SMTP_PORT",
  "SMTP_SECURE",
  "SMTP_REQUIRE_TLS",
  "SMTP_AUTH_REQUIRED",
  "SMTP_USER",
  "SMTP_PASS",
  "SMTP_FROM",
  "EMAIL_FROM",
  "RESEND_API_KEY",
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "GOOGLE_REFRESH_TOKEN",
  "GOOGLE_REDIRECT_URI",
  "GMAIL_SENDER_EMAIL",
] as const;

const originalEnv = new Map<string, string | undefined>(
  transportEnvNames.map((name) => [name, process.env[name]])
);

function clearTransportEnv() {
  for (const name of transportEnvNames) delete process.env[name];
}

function restoreTransportEnv() {
  for (const [name, value] of originalEnv) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
}

clearTransportEnv();
const { emailDeliveryStatus, sendEmail, sendMail, verifyEmailTransport } = await import("../src/lib/email.js");

assert.equal(emailDeliveryStatus().provider, "none");
assert.equal(emailDeliveryStatus().configured, false);
assert.equal(await verifyEmailTransport(), false);
await assert.rejects(
  sendEmail({ to: "bad\r\nbcc@example.test", subject: "Transport QA", text: "verification message" }),
  (error: unknown) => typeof error === "object" && error !== null && "code" in error
    && error.code === "INVALID_EMAIL_ADDRESS"
);

let message = "";
const smtpServer = net.createServer((socket) => {
  socket.setEncoding("utf8");
  socket.write("220 localhost SMTP QA\r\n");
  let buffer = "";
  let dataMode = false;

  socket.on("data", (chunk) => {
    buffer += chunk;
    while (buffer.includes("\r\n")) {
      const index = buffer.indexOf("\r\n");
      const line = buffer.slice(0, index);
      buffer = buffer.slice(index + 2);
      if (dataMode) {
        if (line === ".") {
          dataMode = false;
          socket.write("250 queued\r\n");
        } else {
          message += `${line}\n`;
        }
        continue;
      }
      if (/^EHLO /i.test(line)) socket.write("250-localhost\r\n250 PIPELINING\r\n");
      else if (/^(MAIL FROM|RCPT TO):/i.test(line)) socket.write("250 ok\r\n");
      else if (/^DATA$/i.test(line)) {
        dataMode = true;
        socket.write("354 end with dot\r\n");
      } else if (/^QUIT$/i.test(line)) {
        socket.write("221 bye\r\n");
        socket.end();
      } else if (/^NOOP$/i.test(line)) socket.write("250 ok\r\n");
      else socket.write("250 ok\r\n");
    }
  });
});

await new Promise<void>((resolve) => smtpServer.listen(0, "127.0.0.1", resolve));
const address = smtpServer.address();
assert(address && typeof address !== "string");

process.env.SMTP_HOST = "127.0.0.1";
process.env.SMTP_PORT = String(address.port);
process.env.SMTP_SECURE = "false";
process.env.SMTP_REQUIRE_TLS = "false";
process.env.SMTP_AUTH_REQUIRED = "false";
process.env.EMAIL_FROM = "Vandrouka QA <qa@localhost>";

try {
  assert.equal(emailDeliveryStatus().provider, "smtp");
  assert.equal(await verifyEmailTransport(), true);
  assert.equal(await sendMail({
    to: "recipient@example.test",
    subject: "SMTP transport QA",
    text: "verification message",
  }), true);
  assert.match(message, /Subject: SMTP transport QA/i);
  assert.match(message, /verification message/i);
  console.log("Email transport QA passed (SMTP priority and validation)");
} finally {
  restoreTransportEnv();
  await new Promise<void>((resolve, reject) => smtpServer.close((error) => error ? reject(error) : resolve()));
}
