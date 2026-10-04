import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { NextRequest } from "next/server";
import sharp from "sharp";

import { ROLE_SETS } from "@/admin/rolePolicy";
import { AdminHttpError, adminErrorResponse, requireAdmin, writeAdminAuditEvent } from "@/admin/server";

export const runtime = "nodejs";

const IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);
const VIDEO_MIMES = new Set(["video/mp4", "video/webm"]);
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const MAX_VIDEO_BYTES = 80 * 1024 * 1024;

function mediaRoot() {
  const configured = process.env.CMS_MEDIA_UPLOAD_DIR?.trim();
  if (configured) return path.resolve(configured);
  if (process.env.NODE_ENV === "production") return "/var/www/vandrouka/server/uploads/cms";
  return path.resolve(process.cwd(), "../server/uploads/cms");
}

function safeBaseName(value: string) {
  const raw = value
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return raw || "media";
}

export async function POST(req: NextRequest) {
  try {
    const admin = await requireAdmin(req.headers, ROLE_SETS.content);
    const form = await req.formData();
    const candidate = form.get("file");
    if (!(candidate instanceof File)) throw new AdminHttpError(400, "Выберите файл");

    const type = candidate.type.toLowerCase();
    const isImage = IMAGE_MIMES.has(type);
    const isVideo = VIDEO_MIMES.has(type);
    if (!isImage && !isVideo) {
      throw new AdminHttpError(400, "Разрешены JPG, PNG, WebP, MP4 и WebM");
    }
    const maxBytes = isImage ? MAX_IMAGE_BYTES : MAX_VIDEO_BYTES;
    if (candidate.size <= 0 || candidate.size > maxBytes) {
      throw new AdminHttpError(400, `Файл слишком большой. Максимум ${Math.round(maxBytes / 1024 / 1024)} МБ.`);
    }

    const root = mediaRoot();
    await fs.mkdir(root, { recursive: true });
    const input = Buffer.from(await candidate.arrayBuffer());
    const stem = safeBaseName(path.parse(candidate.name).name);
    let filename: string;
    let output: Buffer;
    let mimeType: string;

    if (isImage) {
      filename = `${stem}-${randomUUID()}.webp`;
      try {
        output = await sharp(input, { failOn: "error", limitInputPixels: 80_000_000 })
          .rotate()
          .resize({ width: 2560, height: 2560, fit: "inside", withoutEnlargement: true })
          .webp({ quality: 88 })
          .toBuffer();
      } catch {
        throw new AdminHttpError(400, "Изображение повреждено или не поддерживается");
      }
      mimeType = "image/webp";
    } else {
      const ext = type === "video/webm" ? ".webm" : ".mp4";
      filename = `${stem}-${randomUUID()}${ext}`;
      output = input;
      mimeType = type;
    }

    const target = path.resolve(root, filename);
    if (path.dirname(target) !== root) throw new AdminHttpError(400, "Некорректное имя файла");
    await fs.writeFile(target, output, { flag: "wx" });
    const url = `/uploads/cms/${filename}`;

    await writeAdminAuditEvent(
      admin,
      "media.upload",
      "site_media",
      filename,
      null,
      { filename, url, mimeType, size: output.length },
    );

    return Response.json({
      ok: true,
      url,
      kind: isImage ? "image" : "video",
      mimeType,
      size: output.length,
      originalName: candidate.name,
    });
  } catch (error) {
    return adminErrorResponse(error);
  }
}
