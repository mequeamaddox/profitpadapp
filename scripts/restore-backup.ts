/**
 * Restores a ProfitPad backup (backups/db-YYYY-MM-DD.json.gz from the storage
 * bucket) into an EMPTY database.
 *
 * Safe way to restore:
 *   1. In Neon, create a new branch (or database) to restore into.
 *   2. Create the tables there: DATABASE_URL=<new branch url> npx drizzle-kit push
 *   3. DATABASE_URL=<new branch url> npx tsx scripts/restore-backup.ts db-2026-11-29.json.gz --confirm
 *   4. Check the data, then point the app's DATABASE_URL at the restored branch.
 *
 * It refuses to write into tables that already have rows, so it can't
 * overwrite live data by accident.
 */
import fs from "fs";
import { gunzipSync } from "zlib";
import pg from "pg";

async function main() {
  const [file, flag] = process.argv.slice(2);
  if (!file || flag !== "--confirm") {
    console.error("Usage: DATABASE_URL=... npx tsx scripts/restore-backup.ts <backup.json.gz> --confirm");
    process.exit(1);
  }
  if (!process.env.DATABASE_URL) throw new Error("Set DATABASE_URL to the database to restore into");

  const backup = JSON.parse(gunzipSync(fs.readFileSync(file)).toString("utf8"));
  if (backup.format !== "profitpad-backup-v1") throw new Error("Not a ProfitPad backup file");
  const tables = backup.tables as Record<string, Record<string, unknown>[]>;

  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  const q = (name: string) => `"${name.replace(/"/g, '""')}"`;

  for (const table of Object.keys(tables)) {
    const { rows } = await pool.query(`SELECT count(*)::int AS n FROM ${q(table)}`);
    if (rows[0].n > 0) throw new Error(`Table ${table} already has data. Restore into an empty database.`);
  }

  // Insert in passes so tables that reference others (e.g. sales -> users) go in after them
  let pending = Object.keys(tables);
  for (let pass = 0; pending.length && pass < 10; pass++) {
    const failed: string[] = [];
    for (const table of pending) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        for (const row of tables[table]) {
          const cols = Object.keys(row);
          const values = cols.map((c) => {
            const v = row[c];
            return v !== null && typeof v === "object" && !Array.isArray(v) ? JSON.stringify(v) : v;
          });
          await client.query(
            `INSERT INTO ${q(table)} (${cols.map(q).join(", ")}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(", ")})`,
            values,
          );
        }
        await client.query("COMMIT");
        console.log(`Restored ${tables[table].length} rows into ${table}`);
      } catch (error) {
        await client.query("ROLLBACK");
        failed.push(table);
        if (pass === 9) console.error(`${table}: ${(error as Error).message}`);
      } finally {
        client.release();
      }
    }
    pending = failed;
  }

  await pool.end();
  if (pending.length) {
    console.error(`Could not restore: ${pending.join(", ")}`);
    process.exit(1);
  }
  console.log(`Done. Backup from ${backup.createdAt} restored.`);
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
