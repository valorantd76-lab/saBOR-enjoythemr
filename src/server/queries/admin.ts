import "server-only";
import { createSupabaseServerClient } from "@/server/supabase/server";
import { addDays } from "@/lib/dates";
import type { AuditLog, Plan, Profile, Subscription } from "@/types/database";

/*
 * Consultas do painel SUPER ADMIN. Todas usam a sessão do administrador e,
 * portanto, o RLS: o admin lê perfis, assinaturas, planos e auditoria, mas
 * NÃO tem políticas de leitura nas tabelas financeiras dos clientes.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Remove caracteres com significado na sintaxe de filtros do PostgREST. */
export const sanitizeSearch = (q: string) => q.replace(/[,()%*\\:"']/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);

export type ClientRow = Pick<Profile, "id" | "email" | "full_name" | "phone" | "status" | "must_change_password" | "last_sign_in_at" | "created_at" | "suspended_reason"> & {
  subscriptions: (Pick<Subscription, "status" | "current_period_end" | "plan_id"> & { plans: Pick<Plan, "name"> | null }) | null;
};

export interface ClientFilters {
  q: string | null;
  status: "active" | "suspended" | null;
  plan: string | null;
  sub: "active" | "past_due" | "cancelled" | "suspended" | "expired" | null;
  sort: "created_at" | "full_name" | "email" | "last_sign_in_at";
  dir: "asc" | "desc";
  page: number;
  pageSize: number;
}

export function parseClientFilters(sp: Record<string, string | undefined>): ClientFilters {
  const pick = <T extends string>(v: string | undefined, allowed: readonly T[]) => (v && (allowed as readonly string[]).includes(v) ? (v as T) : null);
  return {
    q: sp.q ? sanitizeSearch(sp.q) || null : null,
    status: pick(sp.status, ["active", "suspended"] as const),
    plan: sp.plano && UUID.test(sp.plano) ? sp.plano : null,
    sub: pick(sp.assinatura, ["active", "past_due", "cancelled", "suspended", "expired"] as const),
    sort: pick(sp.ordem, ["created_at", "full_name", "email", "last_sign_in_at"] as const) ?? "created_at",
    dir: sp.dir === "asc" ? "asc" : "desc",
    page: Math.max(1, Math.min(10_000, Number.parseInt(sp.page ?? "1", 10) || 1)),
    pageSize: 20,
  };
}

const CLIENT_SELECT =
  "id, email, full_name, phone, status, must_change_password, last_sign_in_at, created_at, suspended_reason";

export async function listClients(f: ClientFilters, today: string) {
  const supabase = await createSupabaseServerClient();
  const needsInner = !!(f.plan || f.sub);
  let q = supabase
    .from("profiles")
    .select(`${CLIENT_SELECT}, subscriptions${needsInner ? "!inner" : ""}(status, current_period_end, plan_id, plans(name))`, { count: "exact" })
    .eq("role", "client");
  if (f.q) q = q.or(`full_name.ilike.%${f.q}%,email.ilike.%${f.q}%`);
  if (f.status) q = q.eq("status", f.status);
  if (f.plan) q = q.eq("subscriptions.plan_id", f.plan);
  if (f.sub === "expired") q = q.lt("subscriptions.current_period_end", today).in("subscriptions.status", ["active", "past_due"]);
  else if (f.sub) q = q.eq("subscriptions.status", f.sub);
  const from = (f.page - 1) * f.pageSize;
  const { data, count, error } = await q
    .order(f.sort, { ascending: f.dir === "asc", nullsFirst: false })
    .order("id")
    .range(from, from + f.pageSize - 1);
  if (error) throw error;
  return { rows: (data ?? []) as unknown as ClientRow[], total: count ?? 0 };
}

export async function getClient(id: string) {
  if (!UUID.test(id)) return null;
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("profiles")
    .select(`${CLIENT_SELECT}, timezone, suspended_at, subscriptions(*, plans(*))`)
    .eq("id", id)
    .eq("role", "client")
    .maybeSingle();
  return data as unknown as (ClientRow & { timezone: string; suspended_at: string | null; subscriptions: (Subscription & { plans: Plan }) | null }) | null;
}

export async function listPlans() {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("plans").select("*").order("sort_order").order("price_cents");
  return (data ?? []) as Plan[];
}

/** Indicadores do painel: apenas dados de cadastro/assinatura (nenhum dado financeiro de clientes). */
export async function getAdminDashboard(today: string) {
  const supabase = await createSupabaseServerClient();
  const since30 = `${addDays(today, -30)}T00:00:00Z`;
  const head = { count: "exact" as const, head: true };
  const clients = () => supabase.from("profiles").select("id", head).eq("role", "client");
  const [total, active, suspended, new30, admins, subsActive, subsExpired, subsPastDue, plans, latest, recentAccess, audit] = await Promise.all([
    clients(),
    clients().eq("status", "active"),
    clients().eq("status", "suspended"),
    clients().gte("created_at", since30),
    supabase.from("profiles").select("id", head).eq("role", "super_admin"),
    supabase.from("subscriptions").select("id", head).eq("status", "active"),
    supabase.from("subscriptions").select("id", head).in("status", ["active", "past_due"]).lt("current_period_end", today),
    supabase.from("subscriptions").select("id", head).eq("status", "past_due"),
    supabase.from("subscriptions").select("plan_id, status, plans(name, price_cents, billing_interval)").in("status", ["active", "past_due"]),
    supabase.from("profiles").select("id, full_name, email, created_at, status").eq("role", "client").order("created_at", { ascending: false }).limit(6),
    supabase.from("profiles").select("id, full_name, email, last_sign_in_at, role").not("last_sign_in_at", "is", null).order("last_sign_in_at", { ascending: false }).limit(6),
    supabase.from("audit_logs").select("*").order("created_at", { ascending: false }).limit(6),
  ]);

  const byPlan = new Map<string, { name: string; count: number; mrr: number }>();
  for (const s of (plans.data ?? []) as unknown as { plan_id: string; plans: { name: string; price_cents: number; billing_interval: string } | null }[]) {
    const p = byPlan.get(s.plan_id) ?? { name: s.plans?.name ?? "—", count: 0, mrr: 0 };
    p.count += 1;
    const price = Number(s.plans?.price_cents ?? 0);
    p.mrr += s.plans?.billing_interval === "yearly" ? Math.round(price / 12) : price;
    byPlan.set(s.plan_id, p);
  }

  return {
    totals: {
      clients: total.count ?? 0,
      active: active.count ?? 0,
      suspended: suspended.count ?? 0,
      new30: new30.count ?? 0,
      admins: admins.count ?? 0,
      activeSubscriptions: subsActive.count ?? 0,
      expiredSubscriptions: subsExpired.count ?? 0,
      pastDue: subsPastDue.count ?? 0,
    },
    plans: [...byPlan.values()].sort((a, b) => b.count - a.count),
    latestSignups: (latest.data ?? []) as Pick<Profile, "id" | "full_name" | "email" | "created_at" | "status">[],
    recentAccess: (recentAccess.data ?? []) as Pick<Profile, "id" | "full_name" | "email" | "last_sign_in_at" | "role">[],
    recentAudit: (audit.data ?? []) as AuditLog[],
  };
}

export interface AuditFilters {
  q: string | null;
  action: string | null;
  from: string | null;
  to: string | null;
  page: number;
  pageSize: number;
}

export function parseAuditFilters(sp: Record<string, string | undefined>): AuditFilters {
  const date = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
  return {
    q: sp.q ? sanitizeSearch(sp.q) || null : null,
    action: sp.acao && /^[a-z_.]{1,80}$/.test(sp.acao) ? sp.acao : null,
    from: date(sp.de),
    to: date(sp.ate),
    page: Math.max(1, Math.min(10_000, Number.parseInt(sp.page ?? "1", 10) || 1)),
    pageSize: 30,
  };
}

export async function listAuditLogs(f: AuditFilters) {
  const supabase = await createSupabaseServerClient();
  let q = supabase.from("audit_logs").select("*", { count: "exact" });
  if (f.q) q = q.or(`actor_email.ilike.%${f.q}%,target_label.ilike.%${f.q}%`);
  if (f.action) q = q.eq("action", f.action);
  if (f.from) q = q.gte("created_at", `${f.from}T00:00:00`);
  if (f.to) q = q.lt("created_at", `${addDays(f.to, 1)}T00:00:00`);
  const from = (f.page - 1) * f.pageSize;
  const { data, count, error } = await q.order("created_at", { ascending: false }).range(from, from + f.pageSize - 1);
  if (error) throw error;
  return { rows: (data ?? []) as AuditLog[], total: count ?? 0 };
}

/** Autorização de suporte ativa concedida pelo cliente (se houver). */
export async function getActiveSupportGrant(clientId: string) {
  if (!UUID.test(clientId)) return null;
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("support_access_grants")
    .select("*")
    .eq("client_id", clientId)
    .is("revoked_at", null)
    .gt("expires_at", new Date().toISOString())
    .order("expires_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data as { id: string; reason: string; expires_at: string; created_at: string } | null;
}
