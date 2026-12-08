#!/usr/bin/env node
/** Somente desenvolvimento local: remove os objetos do app e reaplica as migrações. */
import { config } from "dotenv";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";
import pg from "pg";

config({ path: resolve(import.meta.dirname, "../.env.local"), quiet: true });
const url = process.env.DATABASE_URL ?? "";
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(url)) {
  console.error("db-reset só pode ser executado contra um banco local.");
  process.exit(1);
}
const c = new pg.Client({ connectionString: url });
await c.connect();
await c.query(`
  delete from auth.users;
  drop trigger if exists on_auth_user_created on auth.users;
  drop trigger if exists on_auth_user_updated on auth.users;
  delete from storage.objects where bucket_id = 'attachments';
  delete from storage.buckets where id = 'attachments';
  drop policy if exists "attachments_owner_select" on storage.objects;
  drop policy if exists "attachments_owner_insert" on storage.objects;
  drop policy if exists "attachments_owner_delete" on storage.objects;
  drop schema public cascade;
  create schema public;
  grant usage on schema public to postgres, anon, authenticated, service_role;
  grant all on schema public to postgres, service_role;
  alter default privileges in schema public grant all on tables to postgres, anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to postgres, anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to postgres, anon, authenticated, service_role;
  drop schema if exists supabase_migrations cascade;
`);
await c.end();
execFileSync("node", [resolve(import.meta.dirname, "db-migrate.mjs")], { stdio: "inherit" });
