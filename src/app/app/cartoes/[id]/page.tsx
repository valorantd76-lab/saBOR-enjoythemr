import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { PageHeader } from "@/components/ui/misc";
import { requireClient } from "@/server/auth/session";
import { createSupabaseServerClient } from "@/server/supabase/server";
import { getFormOptions } from "@/server/queries/options";
import { todayISO } from "@/lib/dates";
import { CardDetailView, type InvoiceItem } from "@/features/cards/card-detail-view";
import type { CardInvoiceView, InvoicePayment } from "@/types/database";

export const metadata: Metadata = { title: "Faturas do cartão" };

export default async function CardDetailPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireClient();
  const { id } = await params;
  const sp = await searchParams;
  if (!z.uuid().safeParse(id).success) notFound();
  const supabase = await createSupabaseServerClient();
  const options = await getFormOptions();
  const card = options.rawCards.find((c) => c.id === id);
  if (!card) notFound();

  const { data: invRows } = await supabase.from("v_card_invoices").select("*").eq("card_id", id).order("reference_month");
  const invoices = ((invRows ?? []) as CardInvoiceView[]).map((i) => ({
    ...i, total_cents: Number(i.total_cents), paid_cents: Number(i.paid_cents), remaining_cents: Number(i.remaining_cents),
  }));
  const wanted = sp.fatura && /^\d{4}-\d{2}-01$/.test(sp.fatura) ? sp.fatura : card.current_reference_month;
  const selected =
    invoices.find((i) => i.reference_month === wanted) ??
    invoices.find((i) => i.reference_month >= card.current_reference_month) ??
    invoices.at(-1) ??
    null;

  const [items, payments] = selected
    ? await Promise.all([
        supabase
          .from("transactions")
          .select("id,description,amount_cents,date,installment_number,installment_total,purchase_id,category:categories(name,color)")
          .eq("invoice_id", selected.id)
          .order("date"),
        supabase.from("invoice_payments").select("*").eq("invoice_id", selected.id).order("payment_date"),
      ])
    : [{ data: [] }, { data: [] }];

  return (
    <>
      <PageHeader title={card.name} description="Faturas, parcelas e pagamentos" />
      <CardDetailView
        card={card}
        invoices={invoices}
        selected={selected}
        items={(items.data ?? []) as unknown as InvoiceItem[]}
        payments={(payments.data ?? []) as InvoicePayment[]}
        accounts={options.accounts}
        cardOptions={options.cards}
        categories={options.categories}
        today={todayISO(session.profile.timezone)}
      />
    </>
  );
}
