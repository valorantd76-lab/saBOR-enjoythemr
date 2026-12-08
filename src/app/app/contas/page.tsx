import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/misc";
import { requireClient } from "@/server/auth/session";
import { getAccounts } from "@/server/queries/finance";
import { createSupabaseServerClient } from "@/server/supabase/server";
import { todayISO } from "@/lib/dates";
import { AccountsView } from "@/features/accounts/accounts-view";
import type { Transfer } from "@/types/database";

export const metadata: Metadata = { title: "Contas bancárias" };

export default async function AccountsPage() {
  const session = await requireClient();
  const supabase = await createSupabaseServerClient();
  const [accounts, { data: transfers }] = await Promise.all([
    getAccounts(),
    supabase.from("transfers").select("*").order("date", { ascending: false }).order("created_at", { ascending: false }).limit(100),
  ]);
  return (
    <>
      <PageHeader title="Contas bancárias" description="Saldos atualizados automaticamente a partir das movimentações." />
      <AccountsView accounts={accounts} transfers={(transfers ?? []) as Transfer[]} today={todayISO(session.profile.timezone)} />
    </>
  );
}
