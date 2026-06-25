import "dotenv/config";
import express from "express";
import http from "http";
import path from "path";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import rateLimit from "express-rate-limit";

import authRouter from "./routes/auth";
import { oauthRouter } from "./routes/auth";
import paymentsRouter from "./routes/payments";
import tripsRouter from "./routes/trips";
import messagesRouter from "./routes/messages";
import tasksRouter from "./routes/tasks";
import contactRouter from "./routes/contact";
import uploadsRouter from "./routes/uploads";

import eventsRouter from "./routes/events";
import geocodeRouter from "./routes/geocode";
import {
  setupWebSocket,
  broadcastNewMessage,
  broadcastReactionUpdate,
  broadcastLocationUpdate,
  broadcastLocationOff,
  broadcastPollVote,
  broadcastTaskUpdate,
  broadcastTaskDelete,
  broadcastMemberJoined,
  broadcastMemberRemoved,
  broadcastRouteUpdated,
} from "./ws/wsServer";
import { pool } from "./db/pool";

const app = express();
const server = http.createServer(app);

// За reverse proxy (nginx / Railway / Render). Кол-во проксей задаётся через
// TRUST_PROXY_HOPS (по умолчанию 1 = один nginx). Без этого express-rate-limit
// видит всех клиентов как один IP (127.0.0.1) и блокирует всех сразу.
app.set("trust proxy", Number(process.env.TRUST_PROXY_HOPS ?? 1));

// ── Security ──────────────────────────────────────────────────────────────────
app.use(helmet());

// Поддержка нескольких origins через FRONTEND_URL (через запятую)
// Пример: FRONTEND_URL=https://vandrouka.vercel.app,https://vandrouka.by
const allowedOrigins = (process.env.FRONTEND_URL ?? "http://localhost:3000")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

app.use(cors({
  origin: (origin, callback) => {
    // Разрешаем запросы без origin (мобильные, Postman, server-to-server)
    if (!origin) return callback(null, true);
    if (allowedOrigins.includes(origin)) return callback(null, true);
    callback(new Error(`CORS: origin ${origin} not allowed`));
  },
  credentials: true,
  methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
}));

// ── Rate limiting ─────────────────────────────────────────────────────────────
const isProd = process.env.NODE_ENV === "production";

// Реальный IP клиента (с учётом trust proxy / nginx X-Forwarded-For)
function getClientIp(req: express.Request): string {
  const xff = req.headers["x-forwarded-for"];
  if (typeof xff === "string" && xff.length > 0) return xff.split(",")[0].trim();
  return req.ip || req.socket?.remoteAddress || "unknown";
}

// Общий мягкий лимит на все запросы — защита от грубого спама.
const limiter = rateLimit({
  windowMs: Number(process.env.RATE_LIMIT_WINDOW_MS ?? 900000),
  max: Number(process.env.RATE_LIMIT_MAX ?? (isProd ? 300 : 5000)),
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: getClientIp,
  handler: (_req, res) => {
    res.status(429).json({ error: "Слишком много запросов. Попробуйте позже." });
  },
});

// Строгий лимит ТОЛЬКО для чувствительных операций (вход/регистрация/сброс пароля).
// Не применяется к /auth/refresh и /auth/me, которые вызываются на каждой загрузке
// страницы — иначе обычный пользователь упирается в лимит до первой попытки входа.
// Ключ = IP + email, чтобы один аккаунт/один IP не блокировал всех остальных.
const authWindowMs = Number(process.env.AUTH_RATE_LIMIT_WINDOW_MS ?? 15 * 60 * 1000);
const authLimiter = rateLimit({
  windowMs: authWindowMs,
  max: Number(process.env.AUTH_RATE_LIMIT_MAX ?? (isProd ? 20 : 1000)),
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true, // успешный вход/регистрация не расходует лимит
  keyGenerator: (req) => {
    const email =
      typeof req.body?.email === "string" ? req.body.email.toLowerCase().trim() : "";
    return `${getClientIp(req)}|${email}`;
  },
  handler: (_req, res) => {
    const retryMinutes = Math.max(1, Math.ceil(authWindowMs / 60000));
    res.status(429).json({
      error: `Слишком много попыток. Попробуйте снова через ${retryMinutes} мин.`,
    });
  },
});

app.use(limiter);

// ── Parsing ───────────────────────────────────────────────────────────────────
// Raw body capture for webhook signature verification — must run before json parser
app.use((req, _res, next) => {
  if (req.path === "/api/payments/webhook") {
    let data = "";
    req.setEncoding("utf8");
    req.on("data", (chunk) => { data += chunk; });
    req.on("end", () => { (req as any).rawBody = data; next(); });
  } else {
    next();
  }
});
app.use(express.json({ limit: "5mb" }));
app.use(express.urlencoded({ extended: true }));
app.use("/uploads", express.static(path.resolve(process.cwd(), "uploads"), {
  fallthrough: false,
  maxAge: "30d",
}));

// ── Logging ───────────────────────────────────────────────────────────────────
if (process.env.NODE_ENV !== "test") {
  app.use(morgan("dev"));
}

// ── Health check ──────────────────────────────────────────────────────────────
app.get("/health", async (_req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ status: "ok", db: "connected", ts: new Date().toISOString() });
  } catch {
    res.status(503).json({ status: "error", db: "disconnected" });
  }
});

// ── Routes ────────────────────────────────────────────────────────────────────
// Строгий лимит — только на чувствительные операции, не на refresh/me/logout.
app.use("/api/auth/login", authLimiter);
app.use("/api/auth/register", authLimiter);
app.use("/api/auth/forgot-password", authLimiter);
app.use("/api/auth/reset-password", authLimiter);
app.use("/api/auth", authRouter);
app.use("/api/auth", oauthRouter);
app.use("/api/payments", paymentsRouter);
app.use("/api/trips", tripsRouter);
app.use("/api/trips", messagesRouter);
app.use("/api/trips", tasksRouter);
app.use("/api/contact", contactRouter);
app.use("/api/uploads", uploadsRouter);

// Публичные роуты геокодинга и событий
app.use("/api", geocodeRouter);
app.use("/api/events", eventsRouter);

// ── 404 ───────────────────────────────────────────────────────────────────────
app.use((_req, res) => {
  res.status(404).json({ error: "Not found" });
});

// ── Error handler ─────────────────────────────────────────────────────────────
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error("[error]", err);
  res.status(500).json({ error: "Internal server error" });
});

// ── WebSocket ─────────────────────────────────────────────────────────────────
const wss = setupWebSocket(server);

// Делаем broadcast доступным в роутах через app.locals
app.locals.broadcastNewMessage = broadcastNewMessage;
app.locals.broadcastReactionUpdate = broadcastReactionUpdate;
app.locals.broadcastLocationUpdate = broadcastLocationUpdate;
app.locals.broadcastLocationOff = broadcastLocationOff;
app.locals.broadcastPollVote = broadcastPollVote;
app.locals.broadcastTaskUpdate = broadcastTaskUpdate;
app.locals.broadcastTaskDelete = broadcastTaskDelete;
app.locals.broadcastMemberJoined = broadcastMemberJoined;
app.locals.broadcastMemberRemoved = broadcastMemberRemoved;
app.locals.broadcastRouteUpdated = broadcastRouteUpdated;

// ── Start ─────────────────────────────────────────────────────────────────────
const PORT = Number(process.env.PORT ?? 4000);
server.listen(PORT, () => {
  console.log(`\n🚀 Vandrouka Server running on http://localhost:${PORT}`);
  console.log(`📡 WebSocket ready at ws://localhost:${PORT}/ws`);
  console.log(`🗄️  Database: ${process.env.DATABASE_URL?.split("@")[1] ?? "configured"}\n`);
});

export { app, server };
