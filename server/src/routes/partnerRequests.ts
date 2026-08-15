import fs from "node:fs";
import path from "node:path";
import { Router, type Request, type Response } from "express";
import multer from "multer";
import sharp from "sharp";
import { z } from "zod";

import { query } from "../db.js";
import { emailSupportAddress, isEmailDeliveryConfigured, sendMail } from "../lib/email.js";
import { uuid } from "../lib/ids.js";

export const partnerRequestsRouter = Router();

const UPLOAD_DIR = path.resolve(process.cwd(), "uploads/partner-requests");
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const MAX_PHOTO_SIZE = 8 * 1024 * 1024;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PHOTO_SIZE },
  fileFilter: (_req, file, cb) => {
    if (["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) cb(null, true);
    else cb(new Error("Разрешены только JPG, PNG и WebP"));
  },
});

const text = (min: number, max: number) => z.string().trim().min(min).max(max);
const optionalText = (max: number) => z.string().trim().max(max).optional().or(z.literal(""));

const catalogSchema = z.object({
  requestType: z.literal("catalog"),
  objectName: text(2, 160),
  category: z.enum(["lodging", "food"]),
  address: text(3, 240),
  contactName: text(2, 120),
  phone: text(5, 60),
  email: z.string().trim().email().max(254),
  description: text(10, 3000),
});

const eventSchema = z.object({
  requestType: z.literal("event"),
  eventName: text(2, 180),
  eventDateTime: text(4, 80),
  venue: text(2, 240),
  category: text(2, 120),
  participationCost: optionalText(120),
  contactName: text(2, 120),
  email: z.string().trim().email().max(254),
  description: text(10, 3000),
  officialUrl: optionalText(500),
});

async function savePhoto(file: Express.Multer.File, id: string): Promise<string> {
  const filename = `partner-${id}.jpg`;
  const outputPath = path.join(UPLOAD_DIR, filename);
  await sharp(file.buffer)
    .rotate()
    .resize({ width: 2200, height: 2200, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 86, mozjpeg: true })
    .toFile(outputPath);
  return `/uploads/partner-requests/${filename}`;
}

async function notifyPartnerRequest(params: {
  id: string;
  type: "catalog" | "event";
  contactName: string;
  email: string;
  lines: string[];
  photoUrl?: string | null;
}) {
  if (!isEmailDeliveryConfigured()) {
    console.log(`[partner-request] ${params.type} ${params.id} from ${params.contactName} <${params.email}>`);
    return;
  }

  const publicAppUrl = (process.env.PUBLIC_APP_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "");
  const photoLine = params.photoUrl
    ? `\nФото: ${publicAppUrl ? `${publicAppUrl}${params.photoUrl}` : params.photoUrl}`
    : "";

  const sent = await sendMail({
    to: emailSupportAddress(),
    replyTo: params.email,
    subject: params.type === "catalog"
      ? `[Партнёрская заявка] Добавление объекта — ${params.contactName}`
      : `[Партнёрская заявка] Добавление мероприятия — ${params.contactName}`,
    text: `Заявка #${params.id}\n${params.lines.join("\n")}${photoLine}`,
  });
  if (!sent) console.warn(`[partner-request] email delivery failed for ${params.id}`);
}

partnerRequestsRouter.post("/", (req: Request, res: Response) => {
  upload.single("photo")(req, res, async (uploadError) => {
    if (uploadError) {
      if (uploadError instanceof multer.MulterError && uploadError.code === "LIMIT_FILE_SIZE") {
        res.status(400).json({ error: "Фотография слишком большая. Максимум 8 MB." });
        return;
      }
      res.status(400).json({ error: uploadError.message || "Не удалось загрузить фотографию" });
      return;
    }

    try {
      const requestType = String(req.body?.requestType ?? "");
      const id = uuid();

      if (requestType === "catalog") {
        const parsed = catalogSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: "Проверьте обязательные поля заявки на добавление объекта" });
          return;
        }

        const body = parsed.data;
        const photoUrl = req.file ? await savePhoto(req.file, id) : null;
        await query(
          `INSERT INTO partner_requests
             (id, request_type, object_name, object_category, address, contact_name, phone, email, description, photo_url)
           VALUES ($1, 'catalog', $2, $3, $4, $5, $6, $7, $8, $9)`,
          [id, body.objectName, body.category, body.address, body.contactName, body.phone, body.email, body.description, photoUrl],
        );

        void notifyPartnerRequest({
          id,
          type: "catalog",
          contactName: body.contactName,
          email: body.email,
          photoUrl,
          lines: [
            `Тип: добавление объекта в каталог`,
            `Объект: ${body.objectName}`,
            `Категория: ${body.category}`,
            `Адрес: ${body.address}`,
            `Контакт: ${body.contactName}`,
            `Телефон: ${body.phone}`,
            `Email: ${body.email}`,
            `Описание: ${body.description}`,
          ],
        }).catch((error) => console.warn("[partner-request] email failed", error));

        res.status(201).json({ ok: true, id });
        return;
      }

      if (requestType === "event") {
        const parsed = eventSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: "Проверьте обязательные поля заявки на добавление мероприятия" });
          return;
        }

        const body = parsed.data;
        await query(
          `INSERT INTO partner_requests
             (id, request_type, event_name, event_datetime, venue, event_category, participation_cost,
              contact_name, email, description, official_url)
           VALUES ($1, 'event', $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
          [
            id,
            body.eventName,
            body.eventDateTime,
            body.venue,
            body.category,
            body.participationCost || null,
            body.contactName,
            body.email,
            body.description,
            body.officialUrl || null,
          ],
        );

        void notifyPartnerRequest({
          id,
          type: "event",
          contactName: body.contactName,
          email: body.email,
          lines: [
            `Тип: добавление мероприятия`,
            `Мероприятие: ${body.eventName}`,
            `Дата и время: ${body.eventDateTime}`,
            `Место проведения: ${body.venue}`,
            `Категория: ${body.category}`,
            `Стоимость участия: ${body.participationCost || "не указана"}`,
            `Контакт: ${body.contactName}`,
            `Email: ${body.email}`,
            `Описание: ${body.description}`,
            `Официальная ссылка: ${body.officialUrl || "не указана"}`,
          ],
        }).catch((error) => console.warn("[partner-request] email failed", error));

        res.status(201).json({ ok: true, id });
        return;
      }

      res.status(400).json({ error: "Неизвестный тип заявки" });
    } catch (error) {
      console.error("[partner-request] create failed", error);
      res.status(500).json({ error: "Не удалось отправить заявку. Попробуйте позже." });
    }
  });
});
