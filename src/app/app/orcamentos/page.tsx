import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/misc";
import { requireClient } from "@/server/auth/session";
import { createSupabaseServerClient } from "@/server/supabase/server";
import { getFormOptions } from "@/server/queries/options";
import { startOfMonth, todayISO } from "@/lib/dates";
import { BudgetsView } from "@/features/budgets/budgets-view";
import type { BudgetProgress } from "@/types/database";

export const metadata: Metadata = { title: "Orçamentos" };

export default async function BudgetsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const session = await requireClient();
  const sp = await searchParams;
  const month = sp.mes && /^\d{4}-\d{2}-01$/.test(sp.mes) ? sp.mes : startOfMonth(todayISO(session.profile.timezone));
  const supabase = await createSupabaseServerClient();
  const [{ data }, options] = await Promise.all([supabase.rpc("fin_budget_progress", { p_month: month }), getFormOptions()]);
  return (
    <>
      <PageHeader title="Orçamentos" description="Limites mensais por categoria com acompanhamento e alertas." />
      <BudgetsView month={month} rows={(data ?? []) as BudgetProgress[]} categories={options.categories} />
    </>
  );
}
