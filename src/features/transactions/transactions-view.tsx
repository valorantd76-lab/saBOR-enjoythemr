"use client";

import { useState } from "react";
import { ArrowDownUp, Copy, CreditCard, Paperclip, Pencil, Plus, Search, Trash2, Receipt } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input, Select } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState, Money } from "@/components/ui/misc";
import { Table, THead, Th, Tr, Td } from "@/components/ui/table";
import { ConfirmDialog, type ConfirmState } from "@/components/ui/confirm-dialog";
import { PeriodFilter } from "@/components/ui/period-filter";
import { formatDate } from "@/lib/dates";
import { PAYMENT_METHOD_LABELS } from "@/lib/labels";
import { deleteTransaction, duplicateTransaction, deleteCardPurchase } from "@/server/actions/finance";
import { getCardPurchase } from "@/server/actions/lookups";
import type { TransactionRow } from "@/server/queries/transactions";
import type { TransactionFilters } from "@/lib/validation/filters";
import { TransactionForm, type TransactionFormValue } from "./transaction-form";
import { CardPurchaseForm, type CardPurchaseValue } from "./card-purchase-form";
import { AttachmentsDialog } from "./attachments-dialog";
import { useUrlState } from "../shared/url-state";
import { Pagination } from "../shared/pagination";
import { ExportMenu } from "../shared/export-menu";
import { RowMenu } from "../shared/row-menu";
import type { CardOption, CategoryOption, Option } from "../shared/options";

type Mode =
  | { kind: "tx"; value?: TransactionFormValue }
  | { kind: "card"; value?: CardPurchaseValue }
  | null;

export function TransactionsView({
  rows,
  count,
  filters,
  totals,
  categories,
  accounts,
  cards,
  today,
}: {
  rows: TransactionRow[];
  count: number;
  filters: TransactionFilters;
  totals: { income: number; expense: number; net: number };
  categories: CategoryOption[];
  accounts: Option[];
  cards: CardOption[];
  today: string;
}) {
  const { set, query, params } = useUrlState();
  const [mode, setMode] = useState<Mode>(null);
  const [confirm, setConfirm] = useState<ConfirmState>(null);
  const [attachFor, setAttachFor] = useState<string | null>(null);
  const [search, setSearch] = useState(filters.q ?? "");

  const editRow = async (t: TransactionRow) => {
    if (t.card_id && t.purchase_id) {
      const p = await getCardPurchase(t.purchase_id);
      if (p) setMode({ kind: "card", value: p });
      return;
    }
    setMode({
      kind: "tx",
      value: {
        id: t.id, type: t.type, description: t.description, amount_cents: Number(t.amount_cents), date: t.date,
        category_id: t.category_id, account_id: t.account_id, status: t.status, payment_method: t.payment_method,
        notes: t.notes, locked: t.bill_id ? "bill" : null,
      },
    });
  };

  const askDelete = (t: TransactionRow) => {
    if (t.bill_id) {
      setConfirm({
        title: "Lançamento de conta a pagar/receber",
        description: "Este lançamento foi gerado pelo pagamento de uma conta. Para removê-lo, estorne o pagamento na tela Pagar e receber.",
        confirmLabel: "Entendi",
        danger: false,
        action: async () => ({ ok: true, message: "Use Pagar e receber → Estornar" }),
      });
      return;
    }
    if (t.card_id && t.purchase_id) {
      setConfirm({
        title: "Excluir compra no cartão?",
        description: `Todas as ${t.installment_total ?? 1} parcela(s) de "${t.description}" serão removidas das faturas.`,
        confirmLabel: "Excluir compra",
        action: () => deleteCardPurchase(t.purchase_id!),
      });
      return;
    }
    setConfirm({
      title: "Excluir lançamento?",
      description: `"${t.description}" será excluído e os saldos recalculados. Esta ação não pode ser desfeita.`,
      confirmLabel: "Excluir",
      action: () => deleteTransaction(t.id),
    });
  };

  const sortBy = (col: TransactionFilters["sort"]) =>
    set({ ordem: col, dir: filters.sort === col && filters.dir === "desc" ? "asc" : "desc" });

  const SortTh = ({ col, children, className }: { col: TransactionFilters["sort"]; children: string; className?: string }) => (
    <Th className={className}>
      <button className="inline-flex items-center gap-1 uppercase hover:text-foreground" onClick={() => sortBy(col)} aria-label={`Ordenar por ${children}`}>
        {children}
        <ArrowDownUp className={`h-3 w-3 ${filters.sort === col ? "text-primary" : "opacity-40"}`} />
      </button>
    </Th>
  );

  return (
    <>
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <PeriodFilter from={filters.period.from} to={filters.period.to} period={filters.period.key} />
        <div className="flex flex-wrap gap-2">
          <ExportMenu report="transactions" query={query} />
          <Button variant="outline" onClick={() => setMode({ kind: "card" })} disabled={cards.length === 0}>
            <CreditCard className="h-4 w-4" /> Compra no cartão
          </Button>
          <Button onClick={() => setMode({ kind: "tx" })}>
            <Plus className="h-4 w-4" /> Nova movimentação
          </Button>
        </div>
      </div>

      <div className="mb-4 grid grid-cols-3 gap-3">
        <Card className="p-3 sm:p-4"><p className="text-xs text-muted">Receitas</p><Money cents={totals.income} className="text-sm font-semibold sm:text-lg" tone="income" /></Card>
        <Card className="p-3 sm:p-4"><p className="text-xs text-muted">Despesas</p><Money cents={totals.expense} className="text-sm font-semibold sm:text-lg" tone="expense" /></Card>
        <Card className="p-3 sm:p-4"><p className="text-xs text-muted">Resultado</p><Money cents={totals.net} className="text-sm font-semibold sm:text-lg" tone="auto" /></Card>
      </div>

      <Card>
        <div className="grid grid-cols-2 gap-2 border-b border-border p-3 sm:p-4 md:grid-cols-3 xl:grid-cols-6">
          <form
            className="relative col-span-2 md:col-span-3 xl:col-span-2"
            onSubmit={(e) => {
              e.preventDefault();
              set({ q: search.trim() || null });
            }}
          >
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <Input
              placeholder="Pesquisar descrição…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onBlur={() => (search.trim() || null) !== filters.q && set({ q: search.trim() || null })}
              className="pl-9"
              aria-label="Pesquisar"
              type="search"
            />
          </form>
          <Select aria-label="Tipo" value={filters.type ?? ""} onChange={(e) => set({ tipo: e.target.value })}>
            <option value="">Todos os tipos</option>
            <option value="income">Receitas</option>
            <option value="expense">Despesas</option>
          </Select>
          <Select aria-label="Status" value={filters.status ?? ""} onChange={(e) => set({ status: e.target.value })}>
            <option value="">Todos os status</option>
            <option value="paid">Efetivados</option>
            <option value="pending">Pendentes</option>
          </Select>
          <Select aria-label="Categoria" value={filters.categoryId ?? ""} onChange={(e) => set({ categoria: e.target.value })}>
            <option value="">Todas as categorias</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.type === "income" ? "↓" : "↑"} {c.name}</option>
            ))}
          </Select>
          <Select
            aria-label="Conta ou cartão"
            value={params.get("conta") ? `a:${params.get("conta")}` : params.get("cartao") ? `c:${params.get("cartao")}` : ""}
            onChange={(e) => {
              const v = e.target.value;
              set({ conta: v.startsWith("a:") ? v.slice(2) : null, cartao: v.startsWith("c:") ? v.slice(2) : null });
            }}
          >
            <option value="">Todas as contas</option>
            <optgroup label="Contas">
              {accounts.map((a) => <option key={a.id} value={`a:${a.id}`}>{a.name}</option>)}
            </optgroup>
            {cards.length > 0 && (
              <optgroup label="Cartões">
                {cards.map((c) => <option key={c.id} value={`c:${c.id}`}>{c.name}</option>)}
              </optgroup>
            )}
          </Select>
        </div>

        {rows.length === 0 ? (
          <EmptyState icon={<Receipt className="h-5 w-5" />} title="Nenhuma movimentação encontrada" description="Ajuste os filtros ou adicione uma nova movimentação." />
        ) : (
          <Table data-testid="transactions-table">
            <THead>
              <tr>
                <SortTh col="date">Data</SortTh>
                <SortTh col="description">Descrição</SortTh>
                <Th>Categoria</Th>
                <Th>Conta / Cartão</Th>
                <Th>Status</Th>
                <SortTh col="amount" className="text-right">Valor</SortTh>
                <Th className="w-10"><span className="sr-only">Ações</span></Th>
              </tr>
            </THead>
            <tbody>
              {rows.map((t) => (
                <Tr key={t.id}>
                  <Td className="hidden whitespace-nowrap text-muted md:table-cell">{formatDate(t.date)}</Td>
                  <Td className="order-first">
                    <div className="flex w-full items-start justify-between gap-3 md:block">
                      <div className="min-w-0">
                        <p className="truncate font-medium">
                          {t.description}
                          {t.installment_total && t.installment_total > 1 && (
                            <span className="ml-1.5 text-xs font-normal text-muted">{t.installment_number}/{t.installment_total}</span>
                          )}
                          {t.attachments.length > 0 && <Paperclip className="ml-1.5 inline h-3 w-3 text-muted" aria-label="Possui anexo" />}
                        </p>
                        <p className="text-xs text-muted md:hidden">{formatDate(t.date)}{t.payment_method ? ` · ${PAYMENT_METHOD_LABELS[t.payment_method]}` : ""}</p>
                        {t.payment_method && <p className="hidden text-xs text-muted md:block">{PAYMENT_METHOD_LABELS[t.payment_method]}</p>}
                      </div>
                      <div className="flex items-center gap-1 md:hidden">
                        <Money cents={t.type === "income" ? t.amount_cents : -t.amount_cents} signed tone={t.type === "income" ? "income" : "expense"} className="font-semibold" />
                      </div>
                    </div>
                  </Td>
                  <Td label="Categoria">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full" style={{ background: t.category?.color ?? "#94a3b8" }} />
                      {t.category?.name ?? "Sem categoria"}
                    </span>
                  </Td>
                  <Td label="Conta">
                    <span className="inline-flex items-center gap-1.5">
                      {t.card ? <CreditCard className="h-3.5 w-3.5 text-muted" /> : null}
                      {t.card?.name ?? t.account?.name ?? "—"}
                    </span>
                  </Td>
                  <Td label="Status">
                    {t.status === "paid" ? <Badge tone="success">Efetivado</Badge> : <Badge tone="warning">Pendente</Badge>}
                  </Td>
                  <Td className="hidden text-right font-medium md:table-cell">
                    <Money cents={t.type === "income" ? t.amount_cents : -t.amount_cents} signed tone={t.type === "income" ? "income" : "expense"} />
                  </Td>
                  <Td className="justify-end">
                    <RowMenu
                      label={`Ações para ${t.description}`}
                      items={[
                        { label: "Editar", icon: <Pencil className="h-4 w-4" />, onSelect: () => void editRow(t) },
                        { label: "Duplicar", icon: <Copy className="h-4 w-4" />, onSelect: () =>
                          setConfirm({ title: "Duplicar lançamento?", description: t.card_id ? "Uma nova compra idêntica será criada no cartão (com todas as parcelas)." : `Uma cópia de "${t.description}" será criada.`, confirmLabel: "Duplicar", danger: false, action: () => duplicateTransaction(t.id) }) },
                        { label: "Anexos", icon: <Paperclip className="h-4 w-4" />, onSelect: () => setAttachFor(t.id) },
                        { label: "Excluir", icon: <Trash2 className="h-4 w-4" />, danger: true, onSelect: () => askDelete(t) },
                      ]}
                    />
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
        <Pagination page={filters.page} pageSize={filters.pageSize} total={count} />
      </Card>

      <Dialog
        open={mode?.kind === "tx"}
        onOpenChange={(o) => !o && setMode(null)}
        title={mode?.kind === "tx" && mode.value?.id ? "Editar movimentação" : "Nova movimentação"}
      >
        {mode?.kind === "tx" && (
          <TransactionForm initial={mode.value} categories={categories} accounts={accounts} today={today} onDone={() => setMode(null)} />
        )}
      </Dialog>
      <Dialog
        open={mode?.kind === "card"}
        onOpenChange={(o) => !o && setMode(null)}
        title={mode?.kind === "card" && mode.value ? "Editar compra no cartão" : "Compra no cartão de crédito"}
        description="Compras parceladas geram uma parcela em cada fatura."
      >
        {mode?.kind === "card" && (
          <CardPurchaseForm initial={mode.value} cards={cards} categories={categories} today={today} onDone={() => setMode(null)} />
        )}
      </Dialog>
      <AttachmentsDialog transactionId={attachFor} onClose={() => setAttachFor(null)} />
      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}
