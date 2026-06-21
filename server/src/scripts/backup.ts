/**
 * Database backup script.
 * Uses pg_dump to create a compressed dump and uploads it to S3.
 * Prunes objects older than BACKUP_RETENTION_DAYS.
 *
 * Run manually: npm run db:backup
 * Or scheduled: see railway.toml cron service comment.
 */

import { execSync } from "child_process";
import { createReadStream, existsSync, unlinkSync } from "fs";
import path from "path";
import os from "os";

const DATABASE_URL = process.env.DATABASE_URL ?? "";
const RETENTION_DAYS = parseInt(process.env.BACKUP_RETENTION_DAYS ?? "30", 10);
const S3_BUCKET = process.env.BACKUP_S3_BUCKET ?? "";
const S3_REGION = process.env.BACKUP_S3_REGION ?? "eu-central-1";
const S3_ACCESS_KEY = process.env.BACKUP_S3_ACCESS_KEY_ID ?? "";
const S3_SECRET_KEY = process.env.BACKUP_S3_SECRET_ACCESS_KEY ?? "";

async function runBackup(): Promise<void> {
  if (!DATABASE_URL) {
    console.error("[backup] DATABASE_URL is not set");
    process.exit(1);
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const filename = `vandrouka-backup-${timestamp}.sql.gz`;
  const tmpPath = path.join(os.tmpdir(), filename);

  console.log(`[backup] Starting backup → ${filename}`);

  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    execSync(`pg_dump "${DATABASE_URL}" | gzip > "${tmpPath}"`, { shell: true } as any);
    console.log(`[backup] pg_dump complete: ${tmpPath}`);
  } catch (err) {
    console.error("[backup] pg_dump failed:", err);
    process.exit(1);
  }

  if (S3_BUCKET && S3_ACCESS_KEY && S3_SECRET_KEY) {
    try {
      // Dynamic import to avoid bundling @aws-sdk if not needed at startup
      const { S3Client, PutObjectCommand, ListObjectsV2Command, DeleteObjectsCommand } = await import(
        "@aws-sdk/client-s3"
      );

      const s3 = new S3Client({
        region: S3_REGION,
        credentials: { accessKeyId: S3_ACCESS_KEY, secretAccessKey: S3_SECRET_KEY },
      });

      // Upload
      await s3.send(
        new PutObjectCommand({
          Bucket: S3_BUCKET,
          Key: `backups/${filename}`,
          Body: createReadStream(tmpPath),
          ContentType: "application/gzip",
        })
      );
      console.log(`[backup] Uploaded to s3://${S3_BUCKET}/backups/${filename}`);

      // Prune old backups
      const list = await s3.send(
        new ListObjectsV2Command({ Bucket: S3_BUCKET, Prefix: "backups/" })
      );
      const cutoff = Date.now() - RETENTION_DAYS * 86400 * 1000;
      const toDelete = (list.Contents ?? []).filter(
        (obj: { LastModified?: Date }) => obj.LastModified && obj.LastModified.getTime() < cutoff
      );
      if (toDelete.length > 0) {
        await s3.send(
          new DeleteObjectsCommand({
            Bucket: S3_BUCKET,
            Delete: { Objects: toDelete.map((o: { Key?: string }) => ({ Key: o.Key! })) },
          })
        );
        console.log(`[backup] Pruned ${toDelete.length} old backup(s)`);
      }
    } catch (err) {
      console.error("[backup] S3 upload/prune failed:", err);
    }
  } else {
    console.log("[backup] S3 not configured — backup saved locally only");
    console.log(`[backup] File: ${tmpPath}`);
    return;
  }

  if (existsSync(tmpPath)) {
    unlinkSync(tmpPath);
  }

  console.log("[backup] Done");
}

runBackup().catch((err) => {
  console.error("[backup] Fatal:", err);
  process.exit(1);
});
