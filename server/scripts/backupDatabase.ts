import "../src/env.js";

import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { copyFile, mkdir, readdir, rename, rm, stat, writeFile, chmod } from "node:fs/promises";
import { createReadStream } from "node:fs";
import path from "node:path";

const databaseUrl = process.env.DATABASE_URL?.trim();
if (!databaseUrl) throw new Error("DATABASE_URL is required for database backup");

const retentionDays = Math.max(1, Number(process.env.DB_BACKUP_RETENTION_DAYS ?? 30) || 30);
const backupDir = process.env.DB_BACKUP_DIR?.trim() || (process.platform === "win32"
  ? path.resolve(process.cwd(), "..", "backups", "postgres")
  : "/var/backups/vandrouka/postgres");
const offsiteDir = process.env.DB_BACKUP_OFFSITE_DIR?.trim() || "";
const requireOffsite = /^(1|true|yes)$/i.test(process.env.DB_BACKUP_REQUIRE_OFFSITE ?? "false");
const pgDumpBin = process.env.DB_BACKUP_PG_DUMP_BIN?.trim() || "pg_dump";
const pgRestoreBin = process.env.DB_BACKUP_PG_RESTORE_BIN?.trim() || "pg_restore";
const excludedTableData = (process.env.DB_BACKUP_EXCLUDE_TABLE_DATA ?? "public.knowledge_chunks")
  .split(",")
  .map((value) => value.trim())
  .filter(Boolean);

function timestamp() {
  return new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function pgEnvironment(urlString: string): NodeJS.ProcessEnv {
  const url = new URL(urlString);
  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") throw new Error("DATABASE_URL must use postgres:// or postgresql://");
  const database = decodeURIComponent(url.pathname.replace(/^\//, ""));
  if (!database) throw new Error("DATABASE_URL is missing database name");
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PGHOST: url.hostname,
    PGPORT: url.port || "5432",
    PGDATABASE: database,
    PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password),
  };
  const sslmode = url.searchParams.get("sslmode");
  if (sslmode) env.PGSSLMODE = sslmode;
  return env;
}

async function run(command: string, args: string[], env: NodeJS.ProcessEnv, capture = false): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      env,
      stdio: capture ? ["ignore", "pipe", "pipe"] : ["ignore", "inherit", "inherit"],
      windowsHide: true,
    });
    let stdout = "";
    let stderr = "";
    if (capture) {
      child.stdout?.on("data", (chunk) => { stdout += String(chunk); });
      child.stderr?.on("data", (chunk) => { stderr += String(chunk); });
    }
    child.once("error", (error) => reject(new Error(`${command} failed to start: ${error.message}`)));
    child.once("close", (code) => {
      if (code === 0) resolve(stdout);
      else reject(new Error(`${command} exited with code ${code}${stderr ? `: ${stderr.trim()}` : ""}`));
    });
  });
}

async function sha256(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    const stream = createReadStream(file);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.once("error", reject);
    stream.once("end", () => resolve(hash.digest("hex")));
  });
}

async function safeMode(file: string, mode: number) {
  if (process.platform === "win32") return;
  await chmod(file, mode);
}

async function prune(directory: string) {
  const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
  const files = await readdir(directory).catch(() => [] as string[]);
  for (const file of files) {
    if (!/^vandrouka_\d{8}T\d{6}Z\.(dump|sha256|json)$/.test(file)) continue;
    const fullPath = path.join(directory, file);
    const info = await stat(fullPath).catch(() => null);
    if (info && info.mtimeMs < cutoff) await rm(fullPath, { force: true });
  }
}

async function copyVerified(source: string, destinationDir: string, expectedHash: string) {
  await mkdir(destinationDir, { recursive: true, mode: 0o700 });
  const destination = path.join(destinationDir, path.basename(source));
  const temp = `${destination}.partial`;
  await copyFile(source, temp);
  const copiedHash = await sha256(temp);
  if (copiedHash !== expectedHash) {
    await rm(temp, { force: true });
    throw new Error(`Offsite backup checksum mismatch for ${destination}`);
  }
  await rename(temp, destination);
  await safeMode(destination, 0o600);
  return destination;
}

async function main() {
  if (requireOffsite && !offsiteDir) throw new Error("DB_BACKUP_REQUIRE_OFFSITE=true but DB_BACKUP_OFFSITE_DIR is empty");
  await mkdir(backupDir, { recursive: true, mode: 0o700 });
  await safeMode(backupDir, 0o700);

  const stamp = timestamp();
  const baseName = `vandrouka_${stamp}`;
  const dumpPath = path.join(backupDir, `${baseName}.dump`);
  const tempDumpPath = `${dumpPath}.partial`;
  const checksumPath = path.join(backupDir, `${baseName}.sha256`);
  const manifestPath = path.join(backupDir, `${baseName}.json`);
  const env = pgEnvironment(databaseUrl);

  console.log(`[backup] creating ${dumpPath}`);
  const args = ["--format=custom", "--no-owner", "--no-privileges", `--file=${tempDumpPath}`];
  for (const table of excludedTableData) args.push(`--exclude-table-data=${table}`);
  await run(pgDumpBin, args, env);

  const listing = await run(pgRestoreBin, ["--list", tempDumpPath], env, true);
  if (!listing.includes("TABLE") && !listing.includes("SCHEMA")) {
    await rm(tempDumpPath, { force: true });
    throw new Error("pg_restore --list did not recognize the generated dump");
  }

  await rename(tempDumpPath, dumpPath);
  await safeMode(dumpPath, 0o600);
  const digest = await sha256(dumpPath);
  await writeFile(checksumPath, `${digest}  ${path.basename(dumpPath)}\n`, { mode: 0o600 });

  const info = await stat(dumpPath);
  const manifest = {
    createdAt: new Date().toISOString(),
    database: env.PGDATABASE,
    format: "postgres-custom",
    dumpFile: path.basename(dumpPath),
    bytes: info.size,
    sha256: digest,
    retentionDays,
    excludedTableData,
    includesSchemas: "all schemas in DATABASE_URL (including public and cms)",
    verification: "pg_restore --list passed",
    offsite: offsiteDir || null,
  };
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, { mode: 0o600 });

  if (offsiteDir) {
    console.log(`[backup] copying verified backup to ${offsiteDir}`);
    await copyVerified(dumpPath, offsiteDir, digest);
    await copyVerified(checksumPath, offsiteDir, await sha256(checksumPath));
    await copyVerified(manifestPath, offsiteDir, await sha256(manifestPath));
    await prune(offsiteDir);
  }
  await prune(backupDir);

  console.log(`[backup] OK ${dumpPath} (${info.size} bytes, sha256=${digest})`);
  if (!offsiteDir) console.warn("[backup] WARNING: no offsite destination configured; set DB_BACKUP_OFFSITE_DIR to satisfy disaster-recovery storage requirements");
}

main().catch(async (error) => {
  console.error("[backup] FAILED", error);
  process.exitCode = 1;
});
