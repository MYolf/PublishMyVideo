import { loadEnvConfig } from "@next/env";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { getDb } from "@/lib/db";

loadEnvConfig(process.cwd());

async function main() {
  const db = getDb();
  await db.unsafe(`CREATE TABLE IF NOT EXISTS schema_migration (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
  const directory = path.join(process.cwd(), "database", "migrations");
  const migrations = (await readdir(directory)).filter(name => name.endsWith(".sql")).sort();
  for (const name of migrations) {
    await db.begin(async tx => {
      const [exists] = await tx<{ name: string }[]>`SELECT name FROM schema_migration WHERE name = ${name}`;
      if (exists) return;
      const contents = await readFile(path.join(directory, name), "utf8");
      await tx.unsafe(contents);
      await tx`INSERT INTO schema_migration (name) VALUES (${name})`;
      console.info(`Applied ${name}`);
    });
  }
  await db.end({ timeout: 5 });
}

main().catch(error => { console.error("Database migration failed", error); process.exitCode = 1; });
