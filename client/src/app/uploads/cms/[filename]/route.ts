import fs from "node:fs/promises";
import path from "node:path";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MIME_BY_EXT: Record<string, string> = {
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
};

function mediaRoot() {
  const configured = process.env.CMS_MEDIA_UPLOAD_DIR?.trim();
  if (configured) return path.resolve(configured);
  if (process.env.NODE_ENV === "production") return "/var/www/vandrouka/server/uploads/cms";
  return path.resolve(process.cwd(), "../server/uploads/cms");
}

function resolvedFile(filename: string) {
  let decoded: string;
  try {
    decoded = decodeURIComponent(filename);
  } catch {
    return null;
  }
  if (!/^[a-zA-Z0-9._-]+$/.test(decoded) || decoded.includes("..")) return null;
  const root = mediaRoot();
  const target = path.resolve(root, decoded);
  if (path.dirname(target) !== root) return null;
  return { target, ext: path.extname(decoded).toLowerCase() };
}

function commonHeaders(ext: string, size: number) {
  return {
    "Content-Type": MIME_BY_EXT[ext] ?? "application/octet-stream",
    "Accept-Ranges": "bytes",
    "Cache-Control": "public, max-age=31536000, immutable",
    "Content-Length": String(size),
    "X-Content-Type-Options": "nosniff",
  };
}

async function statFile(filename: string) {
  const resolved = resolvedFile(filename);
  if (!resolved || !MIME_BY_EXT[resolved.ext]) return null;
  try {
    const stat = await fs.stat(resolved.target);
    if (!stat.isFile()) return null;
    return { ...resolved, size: stat.size };
  } catch {
    return null;
  }
}

export async function HEAD(_request: Request, context: { params: Promise<{ filename: string }> }) {
  const { filename } = await context.params;
  const file = await statFile(filename);
  if (!file) return new Response(null, { status: 404 });
  return new Response(null, { status: 200, headers: commonHeaders(file.ext, file.size) });
}

export async function GET(request: Request, context: { params: Promise<{ filename: string }> }) {
  const { filename } = await context.params;
  const file = await statFile(filename);
  if (!file) return new Response("Not found", { status: 404 });

  const range = request.headers.get("range");
  if (!range) {
    const bytes = await fs.readFile(file.target);
    return new Response(new Uint8Array(bytes), { status: 200, headers: commonHeaders(file.ext, bytes.length) });
  }

  const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  if (!match) {
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${file.size}` } });
  }
  let start = match[1] ? Number(match[1]) : 0;
  let end = match[2] ? Number(match[2]) : file.size - 1;
  if (!match[1] && match[2]) {
    const suffix = Number(match[2]);
    start = Math.max(0, file.size - suffix);
    end = file.size - 1;
  }
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start || start >= file.size) {
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${file.size}` } });
  }
  end = Math.min(end, file.size - 1);
  const handle = await fs.open(file.target, "r");
  try {
    const length = end - start + 1;
    const bytes = Buffer.allocUnsafe(length);
    await handle.read(bytes, 0, length, start);
    return new Response(new Uint8Array(bytes), {
      status: 206,
      headers: {
        ...commonHeaders(file.ext, length),
        "Content-Range": `bytes ${start}-${end}/${file.size}`,
      },
    });
  } finally {
    await handle.close();
  }
}
