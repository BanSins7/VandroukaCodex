import net from "node:net";
import assert from "node:assert/strict";

let message = "";
const server = net.createServer((socket) => {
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

await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
const address = server.address();
assert(address && typeof address !== "string");

process.env.SMTP_HOST = "127.0.0.1";
process.env.SMTP_PORT = String(address.port);
process.env.SMTP_SECURE = "false";
process.env.SMTP_REQUIRE_TLS = "false";
process.env.SMTP_AUTH_REQUIRED = "false";
process.env.EMAIL_FROM = "Vandrouka QA <qa@localhost>";

try {
  const { emailDeliveryStatus, sendMail, verifyEmailTransport } = await import("../src/lib/email.js");
  assert.equal(emailDeliveryStatus().provider, "smtp");
  assert.equal(await verifyEmailTransport(), true);
  assert.equal(await sendMail({
    to: "recipient@example.test",
    subject: "SMTP transport QA",
    text: "verification message",
  }), true);
  assert.match(message, /Subject: SMTP transport QA/i);
  assert.match(message, /verification message/i);
  console.log("SMTP transport QA passed");
} finally {
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
}
