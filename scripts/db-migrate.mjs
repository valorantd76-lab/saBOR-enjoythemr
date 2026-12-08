#!/usr/bin/env node
/**
 * Aplica as migrações de supabase/migrations em ordem, registrando-as em
 * supabase_migrations.schema_migrations (mesmo formato usado pelo Supabase CLI).
 * Uso: DATABASE_URL=postgres://... node scripts/db-migrate.mjs
 */
import { config } from "dotenv";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import pg from "pg";

config({ path: resolve(import.meta.dirname, "../.env.local"), quiet: true });

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL não definido.");
  process.exit(1);
}

const dir = resolve(import.meta.dirname, "../supabase/migrations");
const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();

const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  await client.query(`create schema if not exists supabase_migrations;
    create table if not exists supabase_migrations.schema_migrations (
      version text primary key, statements text[], name text)`);
  const { rows } = await client.query("select version from supabase_migrations.schema_migrations");
  const applied = new Set(rows.map((r) => r.version));
  for (const file of files) {
    const [version, ...rest] = file.replace(/\.sql$/, "").split("_");
    if (applied.has(version)) continue;
    const sql = readFileSync(resolve(dir, file), "utf8");
    process.stdout.write(`→ ${file} ... `);
    await client.query("begin");
    try {
      await client.query(sql);
      await client.query(
        "insert into supabase_migrations.schema_migrations(version, name, statements) values ($1,$2,$3)",
        [version, rest.join("_"), [sql]],
      );
      await client.query("commit");
      console.log("ok");
    } catch (err) {
      await client.query("rollback");
      console.log("FALHOU");
      throw err;
    }
  }
  await client.query("notify pgrst, 'reload schema'");
  console.log("✔ Migrações aplicadas.");
} finally {
  await client.end();
}
