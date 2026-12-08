import "server-only";
import { cache } from "react";
import { createSupabaseServerClient } from "@/server/supabase/server";
import { addDays, formatDate, startOfMonth, todayISO } from "@/lib/dates";
import { formatCents } from "@/lib/money";
import type {
  BankAccountWithBalance, BillView, BudgetProgress, Category, CreditCardView, Plan, Subscription,
} from "@/types/database";
import type { NotificationItem } from "@/components/layout/notifications";

export const getToday = cache(async (timezone?: string) => todayISO(timezone));

export const getAccounts = cache(async (includeArchived = true): Promise<BankAccountWithBalance[]> => {
  const supabase = await createSupabaseServerClient();
  let q = supabase.from("v_account_balances").select("*").order("is_archived").order("name");
  if (!includeArchived) q = q.eq("is_archived", false);
  const { data } = await q;
  return (data ?? []).map((a) => ({
    ...a,
    initial_balance_cents: Number(a.initial_balance_cents),
    current_balance_cents: Number(a.current_balance_cents),
    projected_balance_cents: Number(a.projected_balance_cents),
  })) as BankAccountWithBalance[];
});

export const getCategories = cache(async (): Promise<Category[]> => {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("categories").select("*").order("type").order("name");
  return (data ?? []) as Category[];
});

export const getCards = cache(async (): Promise<CreditCardView[]> => {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("v_credit_cards").select("*").order("is_archived").order("name");
  return (data ?? []).map((c) => ({
    ...c,
    limit_cents: Number(c.limit_cents),
    used_cents: Number(c.used_cents),
    available_cents: Number(c.available_cents),
  })) as CreditCardView[];
});

export const getMySubscription = cache(async (userId: string) => {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("subscriptions").select("*, plans(*)").eq("user_id", userId).maybeSingle();
  return data as (Subscription & { plans: Plan }) | null;
});

/** Gera ocorrências de contas recorrentes e retorna lembretes (vencidas, a vencer, orçamento). */
export const getReminders = cache(async (timezone: string): Promise<NotificationItem[]> => {
  const supabase = await createSupabaseServerClient();
  const today = todayISO(timezone);
  await supabase.rpc("ensure_bill_occurrences", { p_horizon: addDays(today, 45) });
  const [{ data: bills }, { data: budgets }] = await Promise.all([
    supabase
      .from("v_bills")
      .select("*")
      .eq("status", "pending")
      .lte("due_date", addDays(today, 60))
      .order("due_date")
      .limit(50),
    supabase.rpc("fin_budget_progress", { p_month: startOfMonth(today) }),
  ]);
  const items: NotificationItem[] = [];
  for (const b of (bills ?? []) as BillView[]) {
    const verb = b.kind === "payable" ? "Pagar" : "Receber";
    if (b.days_until_due < 0) {
      items.push({
        id: b.id,
        kind: "overdue",
        title: `${b.description} — vencida`,
        description: `${verb} ${formatCents(b.amount_cents)} · venceu em ${formatDate(b.due_date)}`,
        href: "/app/contas-a-pagar?status=overdue",
      });
    } else if (b.days_until_due <= b.reminder_days_before) {
      items.push({
        id: b.id,
        kind: "due-soon",
        title: b.description,
        description: `${verb} ${formatCents(b.amount_cents)} · ${b.days_until_due === 0 ? "vence hoje" : `vence em ${b.days_until_due} dia(s)`}`,
        href: "/app/contas-a-pagar",
      });
    }
  }
  for (const p of (budgets ?? []) as BudgetProgress[]) {
    if (Number(p.percent) >= p.alert_threshold) {
      items.push({
        id: `budget-${p.budget_id}`,
        kind: "budget",
        title: `Orçamento: ${p.category_name}`,
        description: `${Number(p.percent).toFixed(0)}% utilizado (${formatCents(p.spent_cents)} de ${formatCents(p.amount_cents)})`,
        href: "/app/orcamentos",
      });
    }
  }
  return items;
});
