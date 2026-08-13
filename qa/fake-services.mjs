import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import { loadRuntimeEnv, runtimeDir } from "./env/runtime.mjs";

loadRuntimeEnv(true);
const eventsFile = path.join(runtimeDir, "fake-events.json");
const state = fs.existsSync(eventsFile)
  ? JSON.parse(fs.readFileSync(eventsFile, "utf8"))
  : { mail: [], push: [], openrouter: [], geocode: [] };

function persist() {
  fs.writeFileSync(eventsFile, `${JSON.stringify(state, null, 2)}\n`, "utf8");
}

function parseJson(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.setEncoding("utf8");
    req.on("data", (chunk) => { body += chunk; if (body.length > 1_000_000) reject(new Error("body too large")); });
    req.on("end", () => {
      try { resolve(body ? JSON.parse(body) : {}); } catch (error) { reject(error); }
    });
    req.on("error", reject);
  });
}

function sendJson(res, status, payload) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

const httpServer = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", "http://127.0.0.1:4200");
  try {
    if (req.method === "GET" && url.pathname === "/health") return sendJson(res, 200, { ok: true });
    if (req.method === "GET" && url.pathname === "/events") {
      return sendJson(res, 200, {
        mail: state.mail.map(({ recipient, subjectKey, hasLocalLink }) => ({ recipient, subjectKey, hasLocalLink })),
        push: state.push,
        openrouter: state.openrouter,
        geocode: state.geocode,
      });
    }
    if (req.method === "POST" && url.pathname === "/reset") {
      state.mail = []; state.push = []; state.openrouter = []; state.geocode = []; persist();
      return sendJson(res, 200, { ok: true });
    }
    if (req.method === "POST" && url.pathname === "/push") {
      const body = await parseJson(req);
      state.push.push({ alias: String(body.alias || "unknown"), messageKey: String(body.messageKey || "") });
      persist();
      return sendJson(res, 202, { accepted: true, deliveryId: `qa-push-${state.push.length}` });
    }
    if (req.method === "POST" && url.pathname === "/api/v1/chat/completions") {
      const body = await parseJson(req);
      state.openrouter.push({ model: body.model || null, kind: "chat" }); persist();
      const prompt = Array.isArray(body.messages)
        ? String([...body.messages].reverse().find((message) => message?.role === "user")?.content || "")
        : "";
      const normalizedPrompt = prompt.toLowerCase();
      const content = /ресторан|кафе|поесть|еда/.test(normalizedPrompt)
        ? "Для этой поездки лучше выбирать кафе и рестораны рядом с уже добавленными остановками, чтобы не увеличивать время в дороге. Ориентируйтесь на белорусскую кухню, актуальный график работы и средний чек; перед выездом проверьте бронь напрямую у заведения."
        : /бюджет|расход|стоим/.test(normalizedPrompt)
          ? "Разделите бюджет на транспорт, проживание, питание и активности, а резерв оставьте отдельной суммой. Для текущего маршрута сначала зафиксируйте обязательные расходы, затем распределите остаток по дням поездки."
          : /маршрут|точк|останов/.test(normalizedPrompt)
            ? "Я учту точки текущей поездки и их порядок. Сначала оставьте обязательные места, затем сгруппируйте соседние остановки по дням — так маршрут будет короче и без лишних переездов."
            : "Я отвечу с учётом данных текущей поездки. Напишите вопрос обычной фразой — учту маршрут, даты, бюджет и состав группы.";
      return sendJson(res, 200, {
        id: "qa-openrouter-chat",
        choices: [{ message: { role: "assistant", content } }],
      });
    }
    if (req.method === "POST" && url.pathname === "/api/v1/embeddings") {
      const body = await parseJson(req);
      state.openrouter.push({ model: body.model || null, kind: "embeddings" }); persist();
      return sendJson(res, 200, {
        data: [{ index: 0, embedding: Array.from({ length: 1536 }, (_, index) => (index % 4) / 4) }],
      });
    }
    if (req.method === "GET" && url.pathname === "/search") {
      const query = url.searchParams.get("q") || "";
      state.geocode.push({ kind: "search", query }); persist();
      const foreign = /moscow|москва/i.test(query);
      return sendJson(res, 200, [foreign
        ? { place_id: 1002, display_name: "Москва, Россия", lat: "55.7558", lon: "37.6173" }
        : { place_id: 1001, display_name: "Минск, Беларусь", lat: "53.9006", lon: "27.5590" }]);
    }
    if (req.method === "GET" && url.pathname.startsWith("/route/v1/driving/")) {
      const encoded = decodeURIComponent(url.pathname.slice("/route/v1/driving/".length));
      const coordinates = encoded.split(";").map((point) => point.split(",").map(Number));
      if (coordinates.length < 2 || coordinates.some(([lon, lat]) => !Number.isFinite(lon) || !Number.isFinite(lat))) {
        return sendJson(res, 400, { code: "InvalidQuery", routes: [] });
      }
      return sendJson(res, 200, {
        code: "Ok",
        routes: [{
          distance: Math.max(1, (coordinates.length - 1) * 145_000),
          duration: Math.max(60, (coordinates.length - 1) * 8_400),
          geometry: { type: "LineString", coordinates },
        }],
      });
    }
    if (req.method === "GET" && url.pathname === "/reverse") {
      state.geocode.push({ kind: "reverse" }); persist();
      return sendJson(res, 200, { place_id: 1001, display_name: "Минск, Беларусь", lat: "53.9006", lon: "27.5590" });
    }
    return sendJson(res, 404, { error: "qa_fake_not_found" });
  } catch (error) {
    return sendJson(res, 400, { error: "qa_fake_invalid_request", detail: String(error?.message || error) });
  }
});

function headerValue(raw, name) {
  const match = raw.match(new RegExp(`^${name}:\\s*(.+)$`, "im"));
  return match?.[1]?.trim() || "";
}

function searchableMailBody(raw) {
  const quotedPrintable = raw
    .replace(/=\r?\n/g, "")
    .replace(/=([0-9A-F]{2})/gi, (_match, hex) => String.fromCharCode(Number.parseInt(hex, 16)));
  const decodedBase64 = [];
  const base64Part = /Content-Transfer-Encoding:\s*base64\s*\r?\n(?:[^\r\n]+:\s*[^\r\n]*\r?\n)*\r?\n([A-Za-z0-9+/=\r\n]+)/gi;
  for (const match of raw.matchAll(base64Part)) {
    try { decodedBase64.push(Buffer.from(match[1].replace(/\s/g, ""), "base64").toString("utf8")); } catch { /* ignore malformed MIME part */ }
  }
  return `${raw}\n${quotedPrintable}\n${decodedBase64.join("\n")}`;
}

const smtpServer = net.createServer((socket) => {
  let buffer = "";
  let dataMode = false;
  let dataLines = [];
  let recipients = [];
  socket.setEncoding("utf8");
  socket.write("220 qa-smtp ESMTP\r\n");
  socket.on("data", (chunk) => {
    buffer += chunk;
    while (buffer.includes("\n")) {
      const index = buffer.indexOf("\n");
      const line = buffer.slice(0, index).replace(/\r$/, "");
      buffer = buffer.slice(index + 1);
      if (dataMode) {
        if (line === ".") {
          const raw = dataLines.join("\r\n");
          const searchable = searchableMailBody(raw);
          state.mail.push({
            recipient: recipients[0] || "",
            subjectKey: headerValue(raw, "X-QA-Subject-Key") || "application-generated",
            hasLocalLink: /http:\/\/(?:127\.0\.0\.1|localhost):3100[\s\S]{0,80}(?:verify-email|auth)/i.test(searchable),
          });
          persist();
          dataMode = false; dataLines = []; recipients = [];
          socket.write("250 2.0.0 queued\r\n");
        } else {
          dataLines.push(line.startsWith("..") ? line.slice(1) : line);
        }
        continue;
      }
      const command = line.toUpperCase();
      if (command.startsWith("EHLO") || command.startsWith("HELO")) socket.write("250-qa-smtp\r\n250 PIPELINING\r\n");
      else if (command.startsWith("MAIL FROM")) socket.write("250 2.1.0 ok\r\n");
      else if (command.startsWith("RCPT TO")) {
        recipients.push(line.match(/<([^>]+)>/)?.[1] || line.slice(8).trim());
        socket.write("250 2.1.5 ok\r\n");
      } else if (command === "DATA") {
        dataMode = true; socket.write("354 end with <CRLF>.<CRLF>\r\n");
      } else if (command === "RSET" || command === "NOOP") socket.write("250 2.0.0 ok\r\n");
      else if (command === "QUIT") { socket.write("221 2.0.0 bye\r\n"); socket.end(); }
      else socket.write("250 2.0.0 ok\r\n");
    }
  });
});

httpServer.listen(4200, "127.0.0.1", () => console.log("[qa-fakes] HTTP ready on 127.0.0.1:4200"));
smtpServer.listen(4125, "127.0.0.1", () => console.log("[qa-fakes] SMTP ready on 127.0.0.1:4125"));

function shutdown() {
  httpServer.close(); smtpServer.close();
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
