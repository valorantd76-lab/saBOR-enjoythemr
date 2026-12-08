"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, Pencil, Receipt, ShoppingBag, Trash2, Undo2, Wallet } from "lucide-react";
import { Button, buttonClasses } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { EmptyState, Money } from "@/components/ui/misc";
import { ConfirmDialog, type ConfirmState } from "@/components/ui/confirm-dialog";
import { formatDate, formatMonth } from "@/lib/dates";
import { INVOICE_STATUS_LABELS } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { deleteCardPurchase, deleteInvoicePayment } from "@/server/actions/finance";
import { getCardPurchase } from "@/server/actions/lookups";
import type { CardInvoiceView, CreditCardView, InvoicePayment } from "@/types/database";
import { CreditCardVisual } from "./credit-card-visual";
import { InvoicePaymentForm } from "./invoice-payment-form";
import { CardPurchaseForm, type CardPurchaseValue } from "../transactions/card-purchase-form";
import { RowMenu } from "../shared/row-menu";
import type { CardOption, CategoryOption, Option } from "../shared/options";

const tone = { open: "info", closed: "warning", paid: "success", overdue: "danger" } as const;

export interface InvoiceItem {
  id: string;
  description: string;
  amount_cents: number;
  date: string;
  installment_number: number | null;
  installment_total: number | null;
  purchase_id: string | null;
  category: { name: string; color: string } | null;
}

export function CardDetailView({ card, invoices, selected, items, payments, accounts, cardOptions, categories, today }: {
  card: CreditCardView;
  invoices: CardInvoiceView[];
  selected: CardInvoiceView | null;
  items: InvoiceItem[];
  payments: InvoicePayment[];
  accounts: Option[];
  cardOptions: CardOption[];
  categories: CategoryOption[];
  today: string;
}) {
  const [paying, setPaying] = useState(false);
  const [purchase, setPurchase] = useState<{ value?: CardPurchaseValue } | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState>(null);
  const accName = (id: string) => accounts.find((a) => a.id === id)?.name ?? "Conta";
  const future = invoices.filter((i) => i.reference_month > card.current_reference_month);
  const futureTotal = future.reduce((s, i) => s + Number(i.total_cents), 0);

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Link href="/app/cartoes" className={buttonClasses("ghost", "sm")}><ArrowLeft className="h-4 w-4" /> Cartões</Link>
        {!card.is_archived && (
          <Button onClick={() => setPurchase({})}><ShoppingBag className="h-4 w-4" /> Nova compra</Button>
        )}
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[320px_1fr]">
        <div className="space-y-4">
          <Card className="p-4">
            <CreditCardVisual name={card.name} brand={card.brand} lastDigits={card.last_digits} color={card.color} limit={card.limit_cents} used={card.used_cents} />
            <p className="mt-3 text-xs text-muted">Fecha dia {card.closing_day} · vence dia {card.due_day}</p>
          </Card>
          <Card>
            <CardHeader title="Próximas faturas" description={`Parcelas futuras: ${future.length ? "" : "nenhuma"}`} />
            <CardBody className="pt-3">
              {future.length === 0 ? <p className="text-sm text-muted">Sem parcelas futuras.</p> : (
                <ul className="space-y-2 text-sm">
                  {future.map((i) => (
                    <li key={i.id} className="flex justify-between"><span>{formatMonth(i.reference_month, true)}</span><Money cents={i.total_cents} /></li>
                  ))}
                  <li className="flex justify-between border-t border-border pt-2 font-medium"><span>Total futuro</span><Money cents={futureTotal} /></li>
                </ul>
              )}
            </CardBody>
          </Card>
        </div>

        <div className="min-w-0 space-y-4">
          <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Faturas">
            {invoices.map((i) => (
              <Link
                key={i.id}
                role="tab"
                aria-selected={selected?.id === i.id}
                href={`/app/cartoes/${card.id}?fatura=${i.reference_month}`}
                scroll={false}
                className={cn(
                  "shrink-0 rounded-lg border px-3 py-2 text-left transition-colors",
                  selected?.id === i.id ? "border-primary bg-primary/5" : "border-border bg-surface hover:bg-surface-2",
                )}
              >
                <p className="text-xs text-muted">{formatMonth(i.reference_month)}</p>
                <p className="tabular text-sm font-medium"><Money cents={i.total_cents} /></p>
              </Link>
            ))}
          </div>

          {!selected ? (
            <Card><EmptyState icon={<Receipt className="h-5 w-5" />} title="Nenhuma fatura ainda" description="As faturas são criadas automaticamente ao registrar compras." /></Card>
          ) : (
            <>
              <Card data-testid="invoice-summary">
                <div className="flex flex-wrap items-start justify-between gap-3 p-4 sm:p-5">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="font-semibold">Fatura de {formatMonth(selected.reference_month, true)}</h2>
                      <Badge tone={tone[selected.status]}>{INVOICE_STATUS_LABELS[selected.status]}</Badge>
                    </div>
                    <p className="mt-1 text-xs text-muted">Fecha em {formatDate(selected.closing_date)} · vence em {formatDate(selected.due_date)}</p>
                  </div>
                  {Number(selected.remaining_cents) > 0 && (
                    <Button onClick={() => setPaying(true)}><Wallet className="h-4 w-4" /> Pagar fatura</Button>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-2 border-t border-border p-4 text-sm sm:p-5">
                  <div><p className="text-xs text-muted">Total</p><Money cents={selected.total_cents} className="font-semibold" /></div>
                  <div><p className="text-xs text-muted">Pago</p><Money cents={selected.paid_cents} className="font-semibold text-success" /></div>
                  <div><p className="text-xs text-muted">Em aberto</p><Money cents={selected.remaining_cents} className="font-semibold" /></div>
                </div>
              </Card>

              <Card>
                <CardHeader title="Lançamentos da fatura" description={`${items.length} item(ns)`} />
                <CardBody className="pt-2">
                  {items.length === 0 ? <p className="py-4 text-sm text-muted">Sem lançamentos.</p> : (
                    <ul className="divide-y divide-border">
                      {items.map((t) => (
                        <li key={t.id} className="flex items-center gap-3 py-2.5">
                          <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: t.category?.color ?? "#94a3b8" }} />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium">
                              {t.description}
                              {t.installment_total && t.installment_total > 1 && <span className="ml-1.5 text-xs font-normal text-muted">{t.installment_number}/{t.installment_total}</span>}
                            </p>
                            <p className="text-xs text-muted">{formatDate(t.date)} · {t.category?.name ?? "Sem categoria"}</p>
                          </div>
                          <Money cents={t.amount_cents} className="text-sm font-medium" />
                          {t.purchase_id && (
                            <RowMenu items={[
                              { label: "Editar compra", icon: <Pencil className="h-4 w-4" />, onSelect: async () => {
                                const p = await getCardPurchase(t.purchase_id!);
                                if (p) setPurchase({ value: p });
                              } },
                              { label: "Excluir compra", icon: <Trash2 className="h-4 w-4" />, danger: true, onSelect: () => setConfirm({
                                title: "Excluir compra?", description: `Todas as parcelas de "${t.description}" serão removidas.`, confirmLabel: "Excluir",
                                action: () => deleteCardPurchase(t.purchase_id!),
                              }) },
                            ]} />
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </CardBody>
              </Card>

              <Card>
                <CardHeader title="Pagamentos" />
                <CardBody className="pt-2">
                  {payments.length === 0 ? <p className="py-2 text-sm text-muted">Nenhum pagamento registrado.</p> : (
                    <ul className="divide-y divide-border">
                      {payments.map((p) => (
                        <li key={p.id} className="flex items-center gap-3 py-2.5 text-sm">
                          <div className="min-w-0 flex-1">
                            <p className="font-medium">{formatDate(p.payment_date)} · {accName(p.account_id)}</p>
                            {p.notes && <p className="text-xs text-muted">{p.notes}</p>}
                          </div>
                          <Money cents={p.amount_cents} className="font-medium" />
                          <button
                            className="rounded p-1.5 text-muted hover:bg-surface-2 hover:text-danger"
                            aria-label="Estornar pagamento"
                            onClick={() => setConfirm({
                              title: "Estornar pagamento?", description: "O valor volta para a conta e a fatura fica em aberto novamente.", confirmLabel: "Estornar",
                              action: () => deleteInvoicePayment(p.id),
                            })}
                          >
                            <Undo2 className="h-4 w-4" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardBody>
              </Card>
            </>
          )}
        </div>
      </div>

      <Dialog open={paying} onOpenChange={setPaying} title="Pagar fatura">
        {paying && selected && (
          <InvoicePaymentForm invoiceId={selected.id} remaining={Number(selected.remaining_cents)} accounts={accounts} defaultAccountId={card.default_account_id} today={today} onDone={() => setPaying(false)} />
        )}
      </Dialog>
      <Dialog open={!!purchase} onOpenChange={(o) => !o && setPurchase(null)} title={purchase?.value ? "Editar compra" : "Nova compra"}>
        {purchase && <CardPurchaseForm cards={cardOptions} categories={categories} today={today} initial={purchase.value} defaultCardId={card.id} onDone={() => setPurchase(null)} />}
      </Dialog>
      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}
