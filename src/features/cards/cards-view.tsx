"use client";

import Link from "next/link";
import { useState } from "react";
import { Archive, ArchiveRestore, CreditCard, Pencil, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { EmptyState, Money } from "@/components/ui/misc";
import { ConfirmDialog, type ConfirmState } from "@/components/ui/confirm-dialog";
import { formatDate } from "@/lib/dates";
import { INVOICE_STATUS_LABELS } from "@/lib/labels";
import { deleteCreditCard, setCreditCardArchived } from "@/server/actions/finance";
import type { CardInvoiceView, CreditCardView } from "@/types/database";
import { CardForm } from "./card-form";
import { CreditCardVisual } from "./credit-card-visual";
import { CardPurchaseForm } from "../transactions/card-purchase-form";
import { RowMenu } from "../shared/row-menu";
import type { CardOption, CategoryOption, Option } from "../shared/options";

export function CardsView({ cards, currentInvoices, futureByCard, accounts, categories, cardOptions, today }: {
  cards: CreditCardView[];
  currentInvoices: Record<string, CardInvoiceView | undefined>;
  futureByCard: Record<string, number>;
  accounts: Option[];
  categories: CategoryOption[];
  cardOptions: CardOption[];
  today: string;
}) {
  const [dialog, setDialog] = useState<{ value?: CreditCardView } | null>(null);
  const [purchaseFor, setPurchaseFor] = useState<string | null | undefined>(undefined);
  const [confirm, setConfirm] = useState<ConfirmState>(null);

  return (
    <>
      <div className="mb-4 flex flex-wrap justify-end gap-2">
        <Button variant="outline" onClick={() => setPurchaseFor(null)} disabled={!cards.some((c) => !c.is_archived)}>
          <ShoppingBag className="h-4 w-4" /> Nova compra
        </Button>
        <Button onClick={() => setDialog({})}><Plus className="h-4 w-4" /> Novo cartão</Button>
      </div>
      {cards.length === 0 ? (
        <Card><EmptyState icon={<CreditCard className="h-5 w-5" />} title="Nenhum cartão cadastrado" description="Cadastre seus cartões para controlar limite, faturas e parcelas." action={<Button onClick={() => setDialog({})}><Plus className="h-4 w-4" />Novo cartão</Button>} /></Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {cards.map((c) => {
            const inv = currentInvoices[c.id];
            return (
              <Card key={c.id} className={`p-4 ${c.is_archived ? "opacity-60" : ""}`} data-testid="credit-card">
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs text-muted">
                    Fecha dia {c.closing_day} · vence dia {c.due_day}
                    {c.is_archived && <Badge>Arquivado</Badge>}
                  </div>
                  <RowMenu label={`Ações para ${c.name}`} items={[
                    { label: "Registrar compra", icon: <ShoppingBag className="h-4 w-4" />, onSelect: () => setPurchaseFor(c.id), hidden: c.is_archived },
                    { label: "Editar", icon: <Pencil className="h-4 w-4" />, onSelect: () => setDialog({ value: c }) },
                    { label: c.is_archived ? "Reativar" : "Arquivar", icon: c.is_archived ? <ArchiveRestore className="h-4 w-4" /> : <Archive className="h-4 w-4" />, onSelect: () => setConfirm({
                      title: c.is_archived ? "Reativar cartão?" : "Arquivar cartão?", danger: false,
                      description: c.is_archived ? "O cartão voltará a aceitar compras." : "O cartão não aceitará novas compras; faturas e histórico são mantidos.",
                      confirmLabel: c.is_archived ? "Reativar" : "Arquivar", action: () => setCreditCardArchived(c.id, !c.is_archived),
                    }) },
                    { label: "Excluir", icon: <Trash2 className="h-4 w-4" />, danger: true, onSelect: () => setConfirm({
                      title: "Excluir cartão?", description: "Só é possível excluir cartões sem compras registradas.", confirmLabel: "Excluir",
                      action: () => deleteCreditCard(c.id),
                    }) },
                  ]} />
                </div>
                <Link href={`/app/cartoes/${c.id}`} className="block rounded-xl focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring">
                  <CreditCardVisual name={c.name} brand={c.brand} lastDigits={c.last_digits} color={c.color} limit={c.limit_cents} used={c.used_cents} />
                </Link>
                <div className="mt-4 grid grid-cols-2 gap-3 border-t border-border pt-3 text-sm">
                  <div>
                    <p className="text-xs text-muted">Fatura atual</p>
                    <Money cents={inv?.total_cents ?? 0} className="font-semibold" />
                    {inv && <p className="text-[11px] text-muted">{INVOICE_STATUS_LABELS[inv.status]} · vence {formatDate(inv.due_date)}</p>}
                  </div>
                  <div>
                    <p className="text-xs text-muted">Próximas faturas</p>
                    <Money cents={futureByCard[c.id] ?? 0} className="font-semibold" />
                    <p className="text-[11px] text-muted">parcelas futuras</p>
                  </div>
                </div>
                <Link href={`/app/cartoes/${c.id}`} className="mt-3 block text-center text-xs font-medium text-primary hover:underline">
                  Ver faturas e histórico
                </Link>
              </Card>
            );
          })}
        </div>
      )}
      <Dialog open={!!dialog} onOpenChange={(o) => !o && setDialog(null)} title={dialog?.value ? "Editar cartão" : "Novo cartão de crédito"}>
        {dialog && <CardForm initial={dialog.value} accounts={accounts} onDone={() => setDialog(null)} />}
      </Dialog>
      <Dialog open={purchaseFor !== undefined} onOpenChange={(o) => !o && setPurchaseFor(undefined)} title="Compra no cartão de crédito">
        {purchaseFor !== undefined && (
          <CardPurchaseForm cards={cardOptions} categories={categories} today={today} defaultCardId={purchaseFor ?? undefined} onDone={() => setPurchaseFor(undefined)} />
        )}
      </Dialog>
      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}
