import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import pg from "pg";

export const url = () => process.env.NEXT_PUBLIC_SUPABASE_URL!;
export const anonKey = () => process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
export const serviceKey = () => process.env.SUPABASE_SERVICE_ROLE_KEY!;

const noSession = { auth: { persistSession: false, autoRefreshToken: false } };

export function adminClient(): SupabaseClient {
  return createClient(url(), serviceKey(), noSession);
}

export function anonClient(): SupabaseClient {
  return createClient(url(), anonKey(), noSession);
}

export interface TestUser {
  id: string;
  email: string;
  password: string;
  client: SupabaseClient;
}

/** Cria um usuário confirmado via API administrativa e retorna um cliente autenticado. */
export async function createUser(opts: { role?: "client" | "super_admin"; name?: string } = {}): Promise<TestUser> {
  const admin = adminClient();
  const email = `test-${randomUUID().slice(0, 8)}@example.test`;
  const password = `Pw-${randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: opts.name ?? "Usuário Teste" },
  });
  if (error) throw error;
  const id = data.user!.id;
  if (opts.role === "super_admin") {
    const { error: e2 } = await admin.rpc("promote_to_super_admin", { p_email: email, p_force: true });
    if (e2) throw e2;
  }
  const client = createClient(url(), anonKey(), noSession);
  const { error: e3 } = await client.auth.signInWithPassword({ email, password });
  if (e3) throw e3;
  return { id, email, password, client };
}

export async function deleteUser(user: TestUser | undefined) {
  if (!user) return;
  await adminClient().auth.admin.deleteUser(user.id);
}

export async function sql<T extends pg.QueryResultRow = pg.QueryResultRow>(text: string, params: unknown[] = []) {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    return (await client.query<T>(text, params)).rows;
  } finally {
    await client.end();
  }
}

/** Lança se houver erro do Supabase; retorna data. */
export function ok<T>(res: { data: T; error: unknown }): NonNullable<T> {
  if (res.error) throw res.error;
  return res.data as NonNullable<T>;
}

/** Data de hoje (YYYY-MM-DD) no fuso padrão da plataforma. */
export const today = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

/** Soma dias a uma data ISO (YYYY-MM-DD). */
export function addDays(iso: string, days: number) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
