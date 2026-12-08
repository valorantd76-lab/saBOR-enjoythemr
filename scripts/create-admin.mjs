#!/usr/bin/env node
/**
 * Configuração inicial segura do SUPER ADMIN (proprietário da plataforma).
 *
 *   npm run setup:admin -- --email voce@empresa.com --name "Seu Nome"            # convite por e-mail (recomendado)
 *   npm run setup:admin -- --email voce@empresa.com --name "Seu Nome" --password # digita a senha (oculta)
 *
 * Requer NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY (lidos do ambiente ou de .env.local).
 * Nenhuma credencial padrão existe no código. Recusa criar um segundo super admin sem --force.
 */
import { config } from "dotenv";
import { resolve } from "node:path";
import { createInterface } from "node:readline";
import { createClient } from "@supabase/supabase-js";

config({ path: resolve(import.meta.dirname, "../.env.local"), quiet: true });

const args = process.argv.slice(2);
const arg = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : undefined;
};
const flag = (name) => args.includes(`--${name}`);

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");
if (!url || !serviceKey) {
  console.error("Defina NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY.");
  process.exit(1);
}

const email = (arg("email") ?? "").trim().toLowerCase();
const name = arg("name") ?? "Administrador";
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error("Informe um e-mail válido com --email.");
  process.exit(1);
}

function askHidden(question) {
  return new Promise((res) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => {
      if (s.includes(question)) rl.output.write(s);
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write("\n");
      res(answer);
    });
  });
}

const strong = (p) => p.length >= 12 && /[a-z]/.test(p) && /[A-Z]/.test(p) && /\d/.test(p);

const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

const { data: existing } = await admin.from("profiles").select("id,email").eq("role", "super_admin");
if (existing?.length && !flag("force")) {
  console.error(`Já existe super admin (${existing.map((e) => e.email).join(", ")}). Use --force para adicionar outro.`);
  process.exit(1);
}

let userId;
const { data: found } = await admin.from("profiles").select("id").eq("email", email).maybeSingle();
if (found) {
  userId = found.id;
  console.log("Usuário já existe; será promovido a super admin.");
} else if (flag("password")) {
  const password = process.env.ADMIN_PASSWORD ?? (await askHidden("Senha do administrador (mín. 12, maiúsc./minúsc./números): "));
  if (!strong(password)) {
    console.error("Senha fraca. Use ao menos 12 caracteres com maiúsculas, minúsculas e números.");
    process.exit(1);
  }
  const { data, error } = await admin.auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { full_name: name },
  });
  if (error) throw error;
  userId = data.user.id;
} else {
  const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
    data: { full_name: name },
    redirectTo: `${siteUrl}/definir-senha`,
  });
  if (error) throw error;
  userId = data.user.id;
  console.log(`Convite enviado para ${email}. Abra o e-mail para definir a senha.`);
}

const { error: promoteError } = await admin.rpc("promote_to_super_admin", { p_email: email, p_force: flag("force") });
if (promoteError) {
  console.error("Falha ao promover:", promoteError.message);
  process.exit(1);
}
console.log(`✔ ${email} é SUPER ADMIN (id ${userId}).`);
