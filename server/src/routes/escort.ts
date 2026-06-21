import { Router, Response } from "express";
import { body } from "express-validator";
import { query } from "../db/pool";
import { requireAuth, AuthRequest } from "../middleware/auth";
import { validate } from "../middleware/validate";

const router = Router();
router.use(requireAuth);

async function sendTelegram(text: string): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_ESCORT_CHAT_ID;
  if (!token || !chatId) {
    console.warn("[escort] TELEGRAM_BOT_TOKEN or TELEGRAM_ESCORT_CHAT_ID not set — skipping Telegram notification");
    return;
  }
  const url = `https://api.telegram.org/bot${token}/sendMessage`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text, parse_mode: "HTML" }),
  });
  if (!res.ok) {
    const body = await res.text();
    console.error("[escort] Telegram API error:", body);
  }
}

function buildTelegramMessage(data: {
  subtype: string;
  contact: { name: string; email: string; phone?: string };
  tripId?: string | null;
  userId: string;
  fields: Record<string, unknown>;
  comment?: string;
}): string {
  const SUBTYPE_LABELS: Record<string, string> = {
    flight: "✈️ Авиабилеты",
    hotel: "🏨 Отель",
    transfer: "🚗 Трансфер",
  };

  const label = SUBTYPE_LABELS[data.subtype] ?? data.subtype;
  const lines: string[] = [
    `🛎 <b>Новая заявка — ${label}</b>`,
    `━━━━━━━━━━━━━━━━━━━━━━`,
    `👤 ${data.contact.name}`,
    `📧 ${data.contact.email}`,
    `📱 ${data.contact.phone || "не указан"}`,
    `━━━━━━━━━━━━━━━━━━━━━━`,
  ];

  const fieldLabels: Record<string, string> = {
    fromCity: "🏙 Откуда",
    toCity: "📍 Куда",
    departDate: "📅 Дата туда",
    returnDate: "📅 Дата обратно",
    passengers: "👥 Пассажиров",
    preferences: "💬 Пожелания",
    city: "📍 Город",
    checkIn: "📅 Заезд",
    checkOut: "📅 Выезд",
    guests: "👥 Гостей",
    rooms: "🛏 Номеров",
    pickup: "📍 Откуда",
    destination: "📍 Куда",
    transferDate: "📅 Дата",
    passengerCount: "👥 Пассажиров",
  };

  for (const [k, v] of Object.entries(data.fields)) {
    if (v !== undefined && v !== null && v !== "") {
      const lbl = fieldLabels[k] ?? k;
      lines.push(`${lbl}: ${v}`);
    }
  }

  if (data.comment) {
    lines.push(`━━━━━━━━━━━━━━━━━━━━━━`);
    lines.push(`💬 ${data.comment}`);
  }

  lines.push(`━━━━━━━━━━━━━━━━━━━━━━`);
  lines.push(`🆔 User: <code>${data.userId}</code>`);
  if (data.tripId) lines.push(`🗺 Trip: <code>${data.tripId}</code>`);
  lines.push(`⏰ ${new Date().toISOString()}`);

  return lines.join("\n");
}

// POST /api/escort-requests
router.post(
  "/",
  [
    body("contact.name").trim().isLength({ min: 1 }).withMessage("Name is required"),
    body("contact.email").isEmail().withMessage("Valid email is required"),
    body("subtype").isIn(["flight", "hotel", "transfer"]).withMessage("Invalid subtype"),
  ],
  validate,
  async (req: AuthRequest, res: Response) => {
    const { subtype, tripId, contact, comment, ...fields } = req.body as {
      subtype: string;
      tripId?: string | null;
      contact: { name: string; email: string; phone?: string };
      comment?: string;
      [key: string]: unknown;
    };

    const userId = req.user!.sub;

    // Store in bookings table
    let bookingId: string | null = null;
    try {
      const details = { subtype, contact, comment, ...fields };
      const [booking] = await query(
        `INSERT INTO bookings (trip_id, user_id, type, details, status)
         VALUES ($1, $2, 'escort', $3, 'pending')
         RETURNING id`,
        [tripId || null, userId, JSON.stringify(details)]
      );
      bookingId = booking?.id ?? null;
    } catch (err) {
      console.error("[escort] DB insert error:", err);
    }

    // Send Telegram notification (non-blocking)
    const telegramText = buildTelegramMessage({ subtype, contact, tripId, userId, fields, comment });
    sendTelegram(telegramText).catch((e) => console.error("[escort] Telegram send failed:", e));

    res.status(201).json({ success: true, bookingId });
  }
);

export default router;
