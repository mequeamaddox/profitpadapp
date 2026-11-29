import { gzipSync } from "zlib";
import {
  DeleteObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import { pool } from "./db";
import { getBucket, getClient } from "./objectStorage";

/**
 * Nightly database backup to the app's private storage bucket.
 *
 * Neon's free plan only keeps 6 hours of history, so once a day every table
 * (except login sessions and password-reset links) is written as gzipped JSON
 * to backups/db-YYYY-MM-DD.json.gz. The last 30 days are kept.
 * Restore with: npx tsx scripts/restore-backup.ts <file> (see that script).
 */
const PREFIX = "backups/";
const KEEP_DAYS = 30;
const BACKUP_HOUR_UTC = 9; // ~4am US Eastern, a quiet time
const SKIP_TABLES = new Set(["sessions", "password_reset_tokens"]);

const backupsEnabled = () => !!process.env.S3_BUCKET && !!process.env.DATABASE_URL;

async function exists(key: string) {
  try {
    await getClient().send(new HeadObjectCommand({ Bucket: getBucket(), Key: key }));
    return true;
  } catch {
    return false;
  }
}

export async function createBackup(now = new Date()) {
  const { rows: tables } = await pool.query(
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename",
  );
  const data: Record<string, unknown[]> = {};
  for (const { tablename } of tables as { tablename: string }[]) {
    if (SKIP_TABLES.has(tablename)) continue;
    const { rows } = await pool.query(`SELECT * FROM "${tablename.replace(/"/g, '""')}"`);
    data[tablename] = rows;
  }
  const body = gzipSync(
    JSON.stringify({ format: "profitpad-backup-v1", createdAt: now.toISOString(), tables: data }),
  );
  const key = `${PREFIX}db-${now.toISOString().slice(0, 10)}.json.gz`;
  await getClient().send(
    new PutObjectCommand({ Bucket: getBucket(), Key: key, Body: body, ContentType: "application/gzip" }),
  );
  const counts = Object.fromEntries(Object.entries(data).map(([t, r]) => [t, r.length]));
  return { key, bytes: body.length, counts };
}

async function pruneOldBackups(now: Date) {
  const cutoff = new Date(now.getTime() - KEEP_DAYS * 86_400_000).toISOString().slice(0, 10);
  const list = await getClient().send(new ListObjectsV2Command({ Bucket: getBucket(), Prefix: PREFIX }));
  for (const obj of list.Contents ?? []) {
    const day = obj.Key?.match(/db-(\d{4}-\d{2}-\d{2})\.json\.gz$/)?.[1];
    if (day && day < cutoff) {
      await getClient().send(new DeleteObjectCommand({ Bucket: getBucket(), Key: obj.Key! }));
    }
  }
}

/** Takes today's backup if it's past the backup hour and there isn't one yet. Safe to call often. */
export async function runDailyBackup(now = new Date()) {
  if (!backupsEnabled() || now.getUTCHours() < BACKUP_HOUR_UTC) return null;
  const key = `${PREFIX}db-${now.toISOString().slice(0, 10)}.json.gz`;
  if (await exists(key)) return null;
  const result = await createBackup(now);
  console.log(`Database backup saved: ${result.key} (${Math.round(result.bytes / 1024)} KB)`);
  await pruneOldBackups(now);
  return result;
}
