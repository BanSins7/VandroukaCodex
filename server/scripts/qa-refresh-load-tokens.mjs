import fs from "node:fs";
import path from "node:path";
import jwt from "jsonwebtoken";
import dotenv from "dotenv";

function arg(name, fallback = undefined) {
  const prefix = `--${name}=`;
  const found = process.argv.find((value) => value.startsWith(prefix));
  return found ? found.slice(prefix.length) : fallback;
}

function loadEnv() {
  const explicit = arg("env-file");
  const mode = process.env.APP_ENV || process.env.NODE_ENV || "development";
  const candidate = explicit || (mode === "production" ? ".env.production" : ".env.local");
  const envPath = path.resolve(process.cwd(), candidate);
  if (fs.existsSync(envPath)) dotenv.config({ path: envPath, override: false });
  else dotenv.config({ override: false });
}

loadEnv();
const jwtSecret = process.env.JWT_SECRET?.trim();
if (!jwtSecret) throw new Error("[qa-load] JWT_SECRET is required");
const accessTtl = process.env.JWT_ACCESS_TTL || "15m";

const filePath = path.resolve(process.cwd(), arg("file", "../qa/load/auth-users.multi.local.json"));
const parsed = JSON.parse(fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, ""));
const users = Array.isArray(parsed) ? parsed : [parsed];
if (!users.length) throw new Error("[qa-load] fixture is empty");

for (const user of users) {
  if (!user.userId || !user.email || !user.name) throw new Error("[qa-load] invalid fixture user");
  user.accessToken = jwt.sign(
    { sub: user.userId, email: user.email, name: user.name },
    jwtSecret,
    { expiresIn: accessTtl }
  );
}
fs.writeFileSync(filePath, JSON.stringify(users, null, 2), "utf8");
console.log(`[qa-load] refreshed ${users.length} access tokens in ${filePath}`);
