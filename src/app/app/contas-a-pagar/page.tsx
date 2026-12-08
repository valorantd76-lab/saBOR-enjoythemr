import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/misc";
import { requireClient } from "@/server/auth/session";
import { createSupabaseServerClient } from "@/server/supabase/server";
import { getFormOptions } from "@/server/queries/options";
import { listBills, parseBillFilters } from "@/server/queries/bills";
import { addDays, todayISO } from "@/lib/dates";
import { BillsView } from "@/features/bills/bills-view";
import type { BillView } from "@/types/database";

export const metadata: Metadata = { title: "Contas a pagar e receber" };

export default async function BillsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const session = await requireClient();
  const today = todayISO(session.profile.timezone);
  const filters = parseBillFilters(await searchParams, today);
  const supabase = await createSupabaseServerClient();
  await supabase.rpc("ensure_bill_occurrences", { p_horizon: addDays(today, 45) });
  const [bills, options, pendingRes] = await Promise.all([
    listBills(supabase, filters, today),
    getFormOptions(),
    supabase.from("v_bills").select("amount_cents,due_date,days_until_due").eq("kind", filters.kind).eq("status", "pending"),
  ]);
  const pending = (pendingRes.data ?? []) as Pick<BillView, "amount_cents" | "due_date" | "days_until_due">[];
  const overdue = pending.filter((b) => b.days_until_due < 0);
  const next7 = pending.filter((b) => b.days_until_due >= 0 && b.days_until_due <= 7);
  const sum = (rows: typeof pending) => rows.reduce((s, b) => s + Number(b.amount_cents), 0);

  return (
    <>
      <PageHeader title="Contas a pagar e receber" description="Vencimentos, recorrências, lembretes e histórico de pagamentos." />
      <BillsView
        bills={bills}
        kind={filters.kind}
        status={filters.status}
        from={filters.from}
        to={filters.to}
        summary={{ overdue: sum(overdue), overdueCount: overdue.length, next7: sum(next7), next7Count: next7.length, pending: sum(pending) }}
        categories={options.categories}
        accounts={options.accounts}
        today={today}
      />
    </>
  );
}
