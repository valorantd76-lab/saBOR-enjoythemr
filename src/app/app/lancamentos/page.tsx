import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/misc";
import { requireClient } from "@/server/auth/session";
import { createSupabaseServerClient } from "@/server/supabase/server";
import { listTransactions, sumTransactions } from "@/server/queries/transactions";
import { getFormOptions } from "@/server/queries/options";
import { parseTransactionFilters } from "@/lib/validation/filters";
import { todayISO } from "@/lib/dates";
import { TransactionsView } from "@/features/transactions/transactions-view";

export const metadata: Metadata = { title: "Receitas e despesas" };

export default async function TransactionsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const session = await requireClient();
  const today = todayISO(session.profile.timezone);
  const filters = parseTransactionFilters(await searchParams, today);
  const supabase = await createSupabaseServerClient();
  const [{ rows, count }, totals, options] = await Promise.all([
    listTransactions(supabase, filters),
    sumTransactions(supabase, filters),
    getFormOptions(),
  ]);
  return (
    <>
      <PageHeader title="Receitas e despesas" description="Todas as movimentações financeiras, com filtros, pesquisa e exportação." />
      <TransactionsView
        rows={rows}
        count={count}
        filters={filters}
        totals={totals}
        categories={options.categories}
        accounts={options.accounts}
        cards={options.cards.filter((c) => !c.is_archived)}
        today={today}
      />
    </>
  );
}
