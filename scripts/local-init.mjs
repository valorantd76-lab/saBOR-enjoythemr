#!/usr/bin/env node
/**
 * Gera segredos aleatórios para o stack Supabase local e escreve:
 *   - supabase/docker/.env  (usado pelo docker compose)
 *   - .env.local            (usado pelo Next.js)
 * Nunca use estes valores em produção. Não sobrescreve arquivos existentes
 * (use --force para regenerar).
 */
import { randomBytes, createHmac } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const force = process.argv.includes("--force");
const root = resolve(import.meta.dirname, "..");
const dockerEnv = resolve(root, "supabase/docker/.env");
const appEnv = resolve(root, ".env.local");

if (!force && (existsSync(dockerEnv) || existsSync(appEnv))) {
  console.log("Arquivos .env já existem. Use --force para regenerar.");
  process.exit(0);
}

const b64url = (buf) => Buffer.from(buf).toString("base64url");
function signJwt(payload, secret) {
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = b64url(JSON.stringify(payload));
  const sig = createHmac("sha256", secret).update(`${header}.${body}`).digest("base64url");
  return `${header}.${body}.${sig}`;
}

const jwtSecret = randomBytes(40).toString("hex");
const pgPassword = randomBytes(24).toString("hex");
const iat = Math.floor(Date.now() / 1000);
const exp = iat + 60 * 60 * 24 * 365 * 5;
const anonKey = signJwt({ role: "anon", iss: "supabase", iat, exp }, jwtSecret);
const serviceKey = signJwt({ role: "service_role", iss: "supabase", iat, exp }, jwtSecret);

writeFileSync(
  dockerEnv,
  [
    `POSTGRES_PASSWORD=${pgPassword}`,
    `JWT_SECRET=${jwtSecret}`,
    `ANON_KEY=${anonKey}`,
    `SERVICE_ROLE_KEY=${serviceKey}`,
    `SITE_URL=http://localhost:3000`,
    `API_EXTERNAL_URL=http://localhost:54321`,
    "",
  ].join("\n"),
  { mode: 0o600 },
);

writeFileSync(
  appEnv,
  [
    "# Gerado por scripts/local-init.mjs — somente para desenvolvimento local.",
    "NEXT_PUBLIC_SUPABASE_URL=http://localhost:54321",
    `NEXT_PUBLIC_SUPABASE_ANON_KEY=${anonKey}`,
    `SUPABASE_SERVICE_ROLE_KEY=${serviceKey}`,
    "NEXT_PUBLIC_SITE_URL=http://localhost:3000",
    `DATABASE_URL=postgres://postgres:${pgPassword}@localhost:54322/postgres`,
    "MAILPIT_URL=http://localhost:54324",
    "",
  ].join("\n"),
  { mode: 0o600 },
);

console.log("✔ supabase/docker/.env e .env.local gerados.");
