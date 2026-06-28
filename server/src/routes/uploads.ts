import fs from "node:fs";
import path from "node:path";
import { Router, type Response } from "express";
import multer from "multer";
import { queryOne } from "../db.js";
import { requireAuth, type AuthedRequest } from "../auth/middleware.js";
import { uuid } from "../lib/ids.js";

export const uploadsRouter = Router();

const UPLOAD_DIR = path.resolve(process.cwd(), "uploads/avatars");
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const ALLOWED_MIMES = ["image/jpeg", "image/png", "image/webp"];
const MAX_SIZE = 5 * 1024 * 1024;

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || ".jpg";
    cb(null, `avatar-${uuid()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_SIZE },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIMES.includes(file.mimetype)) cb(null, true);
    else cb(new Error(`Недопустимый тип файла: ${file.mimetype}. Разрешены: JPG, PNG, WebP`));
  },
});

uploadsRouter.post("/avatar", requireAuth, (req: AuthedRequest, res: Response) => {
  upload.single("avatar")(req, res, async (err) => {
    if (err) {
      if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
        res.status(400).json({ error: "Файл слишком большой. Максимум 5 MB." });
        return;
      }
      res.status(400).json({ error: err.message });
      return;
    }

    if (!req.file) {
      res.status(400).json({ error: "Файл не загружен" });
      return;
    }

    const avatarUrl = `/uploads/avatars/${req.file.filename}`;
    const user = await queryOne<{ avatar: string | null }>(
      `UPDATE users SET avatar = $1, updated_at = now()
       WHERE id = $2
       RETURNING avatar`,
      [avatarUrl, req.user!.sub]
    );

    res.json({ avatar: user?.avatar ?? avatarUrl, url: avatarUrl });
  });
});
