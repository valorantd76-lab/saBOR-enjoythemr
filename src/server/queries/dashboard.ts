import "server-only";
import { createSupabaseServerClient } from "@/server/supabase/server";
import { addMonths, formatDayMonth, formatMonth, startOfMonth, endOfMonth, addDays, diffDays } from "@/lib/dates";
import { previousPeriod, type Period } from "@/lib/periods";
import type { CategoryTotal } from "@/components/charts/category-bars";
import type { TxListItem } from "@/components/ui/transaction-list";

interface Summary {
  income_cents: number;
  expense_cents: number;
  net_cents: number;
  transaction_count: number;
  pending_income_cents: number;
  pending_expense_cents: number;
}

export async function getSummary(from: string, to: string, accountId?: string | null): Promise<Summary> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("fin_summary", { p_from: from, p_to: to, p_account: accountId ?? null });
  const r = (data?.[0] ?? {}) as Partial<Record<keyof Summary, number | string>>;
  return {
    income_cents: Number(r.income_cents ?? 0),
    expense_cents: Number(r.expense_cents ?? 0),
    net_cents: Number(r.net_cents ?? 0),
    transaction_count: Number(r.transaction_count ?? 0),
    pending_income_cents: Number(r.pending_income_cents ?? 0),
    pending_expense_cents: Number(r.pending_expense_cents ?? 0),
  };
}

export async function getDashboardData(period: Period, today: string) {
  const supabase = await createSupabaseServerClient();
  const prev = previousPeriod(period);
  const balanceFrom = diffDays(period.to, period.from) < 29 ? addDays(period.to, -29) : period.from;
  const balanceBucket = diffDays(period.to, balanceFrom) > 62 ? "month" : "day";
  const sixMonthsFrom = addMonths(startOfMonth(today), -5);

  const [
    current, previous, accounts, series, balance, byCategory, recent, bills, monthly,
  ] = await Promise.all([
    getSummary(period.from, period.to),
    getSummary(prev.from, prev.to),
    supabase.from("v_account_balances").select("current_balance_cents,projected_balance_cents,is_archived"),
    supabase.rpc("fin_timeseries", { p_from: period.from, p_to: period.to, p_bucket: period.bucket }),
    supabase.rpc("fin_balance_series", { p_from: balanceFrom, p_to: period.to, p_bucket: balanceBucket }),
    supabase.rpc("fin_by_category", { p_from: period.from, p_to: period.to, p_type: "expense" }),
    supabase
      .from("transactions")
      .select("id,type,description,amount_cents,date,status,installment_number,installment_total,category:categories(name,color),account:bank_accounts(name),card:credit_cards(name)")
      .lte("date", today)
      .order("date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(8),
    supabase.from("v_bills").select("kind,amount_cents,effective_status,due_date").eq("status", "pending"),
    supabase.rpc("fin_timeseries", { p_from: sixMonthsFrom, p_to: endOfMonth(today), p_bucket: "month" }),
  ]);

  const accRows = (accounts.data ?? []) as Array<{ current_balance_cents: number; projected_balance_cents: number }>;
  const totalBalance = accRows.reduce((s, a) => s + Number(a.current_balance_cents), 0);
  const projectedBalance = accRows.reduce((s, a) => s + Number(a.projected_balance_cents), 0);

  const billRows = (bills.data ?? []) as Array<{ kind: string; amount_cents: number; effective_status: string }>;
  const payable = billRows.filter((b) => b.kind === "payable");
  const receivable = billRows.filter((b) => b.kind === "receivable");

  const fmt = (d: string, bucket: string) => (bucket === "month" ? formatMonth(d) : formatDayMonth(d));

  return {
    current,
    previous,
    totalBalance,
    projectedBalance,
    accountCount: accRows.length,
    payable: {
      total: payable.reduce((s, b) => s + Number(b.amount_cents), 0),
      count: payable.length,
      overdue: payable.filter((b) => b.effective_status === "overdue").length,
    },
    receivable: {
      total: receivable.reduce((s, b) => s + Number(b.amount_cents), 0),
      count: receivable.length,
      overdue: receivable.filter((b) => b.effective_status === "overdue").length,
    },
    series: ((series.data ?? []) as Array<{ bucket: string; income_cents: number; expense_cents: number }>).map((r) => ({
      label: fmt(r.bucket, period.bucket),
      income: Number(r.income_cents),
      expense: Number(r.expense_cents),
    })),
    balance: ((balance.data ?? []) as Array<{ bucket: string; balance_cents: number }>).map((r) => ({
      label: fmt(r.bucket, balanceBucket),
      balance: Number(r.balance_cents),
    })),
    byCategory: ((byCategory.data ?? []) as CategoryTotal[]).map((c) => ({ ...c, total_cents: Number(c.total_cents) })),
    recent: (recent.data ?? []) as unknown as TxListItem[],
    monthly: ((monthly.data ?? []) as Array<{ bucket: string; income_cents: number; expense_cents: number; net_cents: number }>).map((r) => ({
      month: r.bucket,
      income: Number(r.income_cents),
      expense: Number(r.expense_cents),
      net: Number(r.net_cents),
    })),
  };
}
