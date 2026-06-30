#!/usr/bin/env node
/**
 * Converts landing raster images to WebP and hero videos to WebM.
 * Run from server/landing: node scripts/convert-media.mjs
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const landingRoot = path.resolve(__dirname, "..");
const publicDir = path.join(landingRoot, "public");

const IMAGE_EXT = new Set([".jpg", ".jpeg", ".png"]);
const RASTER_EXT = new Set([...IMAGE_EXT, ".webp"]);
const VIDEO_EXT = new Set([".mp4", ".mov", ".m4v"]);

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

function moveRootMediaToPublic() {
  for (const name of fs.readdirSync(landingRoot)) {
    const ext = path.extname(name).toLowerCase();
    if (!RASTER_EXT.has(ext) && !VIDEO_EXT.has(ext)) continue;
    const src = path.join(landingRoot, name);
    if (!fs.statSync(src).isFile()) continue;
    const dest = path.join(publicDir, name);
    if (!fs.existsSync(dest)) {
      fs.renameSync(src, dest);
      console.log(`moved ${name} → public/`);
    } else {
      fs.unlinkSync(src);
      console.log(`removed duplicate root file ${name}`);
    }
  }
}

function convertImage(file) {
  const ext = path.extname(file).toLowerCase();
  if (!IMAGE_EXT.has(ext)) return;
  if (!fs.existsSync(file)) return;
  const out = file.replace(/\.(jpe?g|png)$/i, ".webp");
  if (fs.existsSync(out)) {
    fs.unlinkSync(file);
    return;
  }
  try {
    execFileSync("cwebp", ["-q", "82", file, "-o", out], { stdio: "pipe" });
    fs.unlinkSync(file);
    console.log(`webp ${path.relative(publicDir, out)}`);
  } catch {
    try {
      execFileSync(
        "ffmpeg",
        ["-y", "-i", file, "-pix_fmt", "yuv420p", out],
        { stdio: "pipe" }
      );
      fs.unlinkSync(file);
      console.log(`webp (ffmpeg) ${path.relative(publicDir, out)}`);
    } catch (err) {
      console.warn(`skip ${path.relative(publicDir, file)}: ${err instanceof Error ? err.message : err}`);
    }
  }
}

function convertVideo(input, outputName) {
  const out = path.join(publicDir, outputName);
  if (fs.existsSync(out)) {
    console.log(`skip existing ${outputName}`);
    return;
  }
  execFileSync(
    "ffmpeg",
    [
      "-y",
      "-i",
      input,
      "-an",
      "-c:v",
      "libvpx-vp9",
      "-crf",
      "32",
      "-b:v",
      "0",
      "-row-mt",
      "1",
      "-threads",
      "4",
      out,
    ],
    { stdio: "inherit" }
  );
  console.log(`webm ${outputName}`);
}

function main() {
  fs.mkdirSync(publicDir, { recursive: true });
  moveRootMediaToPublic();

  for (const file of walk(publicDir)) {
    convertImage(file);
  }

  const summerSrc =
    process.env.HERO_SUMMER_VIDEO ??
    "/Users/serafim/Downloads/FInalLending.mp4";
  const winterSrc =
    process.env.HERO_WINTER_VIDEO ??
    "/Users/serafim/Downloads/WinterLendFinal.mp4";

  if (fs.existsSync(summerSrc)) convertVideo(summerSrc, "hero-summer.webm");
  else console.warn(`summer video not found: ${summerSrc}`);

  if (fs.existsSync(winterSrc)) convertVideo(winterSrc, "hero-winter.webm");
  else console.warn(`winter video not found: ${winterSrc}`);

  const legacyHero = path.join(publicDir, "mainvideo30fps.mp4");
  if (fs.existsSync(legacyHero)) {
    fs.unlinkSync(legacyHero);
    console.log("removed legacy mainvideo30fps.mp4");
  }

  for (const file of walk(publicDir)) {
    const ext = path.extname(file).toLowerCase();
    if (VIDEO_EXT.has(ext) && !file.endsWith("hero-summer.webm") && !file.endsWith("hero-winter.webm")) {
      fs.unlinkSync(file);
      console.log(`removed ${path.relative(publicDir, file)}`);
    }
  }
}

main();
