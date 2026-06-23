import { Router, Response } from "express";
import multer from "multer";
import path from "path";
import fs from "fs";
import { v4 as uuidv4 } from "uuid";
import { requireAuth, AuthRequest } from "../middleware/auth";
import { queryOne } from "../db/pool";

const router = Router();

// ── Ensure upload directory exists ────────────────────────────────────────────
const UPLOAD_DIR = path.resolve(process.cwd(), "uploads/avatars");
function ensureUploadDir() {
  if (!fs.existsSync(UPLOAD_DIR)) {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  }
}
// Call immediately to ensure directory exists before multer uses it
ensureUploadDir();

// ── Multer config ─────────────────────────────────────────────────────────────

const ALLOWED_MIMES = ["image/jpeg", "image/png", "image/webp"];
const MAX_SIZE = 5 * 1024 * 1024; // 5 MB

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, UPLOAD_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || ".jpg";
    cb(null, `avatar-${uuidv4()}${ext}`);
  },
});

const fileFilter = (
  _req: any,
  file: Express.Multer.File,
  cb: multer.FileFilterCallback
) => {
  if (ALLOWED_MIMES.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new Error(`Недопустимый тип файла: ${file.mimetype}. Разрешены: JPG, PNG, WebP`));
  }
};

const upload = multer({ storage, fileFilter, limits: { fileSize: MAX_SIZE } });

// ── POST /uploads/avatar ──────────────────────────────────────────────────────
router.post(
  "/avatar",
  requireAuth,
  (req: AuthRequest, res: Response) => {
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

      // Update user's avatar in DB
      const user = await queryOne<{ id: string; email: string; name: string; avatar: string | null }>(
        `UPDATE users SET avatar = $1, updated_at = NOW()
         WHERE id = $2
         RETURNING id, email, name, avatar`,
        [avatarUrl, req.user!.sub]
      );

      res.json({
        avatar: user?.avatar ?? avatarUrl,
        url: avatarUrl,
      });
    });
  }
);

// ── Error handler for multer ──────────────────────────────────────────────────
router.use((err: any, _req: any, res: Response, _next: any) => {
  if (err instanceof multer.MulterError || err.message?.includes("Недопустимый")) {
    res.status(400).json({ error: err.message });
    return;
  }
  res.status(500).json({ error: "Ошибка при загрузке файла" });
});

export default router;
