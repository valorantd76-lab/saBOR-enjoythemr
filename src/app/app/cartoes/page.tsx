import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/misc";
import { requireClient } from "@/server/auth/session";
import { createSupabaseServerClient } from "@/server/supabase/server";
import { getFormOptions } from "@/server/queries/options";
import { todayISO } from "@/lib/dates";
import { CardsView } from "@/features/cards/cards-view";
import type { CardInvoiceView } from "@/types/database";

export const metadata: Metadata = { title: "Cartões de crédito" };

export default async function CardsPage() {
  const session = await requireClient();
  const supabase = await createSupabaseServerClient();
  const options = await getFormOptions();
  const cards = options.rawCards;
  const { data: invoices } = cards.length
    ? await supabase.from("v_card_invoices").select("*").in("card_id", cards.map((c) => c.id))
    : { data: [] };
  const current: Record<string, CardInvoiceView | undefined> = {};
  const future: Record<string, number> = {};
  for (const inv of (invoices ?? []) as CardInvoiceView[]) {
    const card = cards.find((c) => c.id === inv.card_id)!;
    if (inv.reference_month === card.current_reference_month) current[inv.card_id] = { ...inv, total_cents: Number(inv.total_cents) };
    else if (inv.reference_month > card.current_reference_month) future[inv.card_id] = (future[inv.card_id] ?? 0) + Number(inv.total_cents);
  }
  return (
    <>
      <PageHeader title="Cartões de crédito" description="Limites, faturas e parcelas calculados automaticamente." />
      <CardsView
        cards={cards}
        currentInvoices={current}
        futureByCard={future}
        accounts={options.accounts}
        categories={options.categories}
        cardOptions={options.cards}
        today={todayISO(session.profile.timezone)}
      />
    </>
  );
}
