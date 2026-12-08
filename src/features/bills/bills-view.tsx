"use client";

import { useState } from "react";
import { AlertTriangle, Ban, CalendarClock, CheckCircle2, Clock, Pencil, Plus, Repeat, Trash2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Input, Select } from "@/components/ui/input";
import { EmptyState, Money } from "@/components/ui/misc";
import { Table, THead, Th, Tr, Td } from "@/components/ui/table";
import { ConfirmDialog, type ConfirmState } from "@/components/ui/confirm-dialog";
import { formatDate } from "@/lib/dates";
import { BILL_STATUS_LABELS, RECURRENCE_LABELS } from "@/lib/labels";
import { cancelBill, deleteBill, reopenBill, stopBillRecurrence } from "@/server/actions/finance";
import type { BillView } from "@/types/database";
import { BillForm } from "./bill-form";
import { PayBillForm } from "./pay-bill-form";
import { useUrlState } from "../shared/url-state";
import { Segmented } from "../shared/segmented";
import { ExportMenu } from "../shared/export-menu";
import { RowMenu } from "../shared/row-menu";
import type { CategoryOption, Option } from "../shared/options";

const statusTone = { pending: "info", paid: "success", overdue: "danger", cancelled: "neutral" } as const;

export function BillsView({ bills, kind, status, from, to, summary, categories, accounts, today }: {
  bills: BillView[];
  kind: "payable" | "receivable";
  status: string;
  from: string;
  to: string;
  summary: { overdue: number; overdueCount: number; next7: number; next7Count: number; pending: number };
  categories: CategoryOption[];
  accounts: Option[];
  today: string;
}) {
  const { set, query } = useUrlState();
  const [form, setForm] = useState<{ value?: BillView } | null>(null);
  const [paying, setPaying] = useState<BillView | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState>(null);
  const catName = (id: string | null) => categories.find((c) => c.id === id);
  const verb = kind === "payable" ? "Pagar" : "Receber";

  return (
    <>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Segmented
          className="sm:w-72"
          value={kind}
          onChange={(v) => set({ tipo: v })}
          options={[{ value: "payable", label: "A pagar" }, { value: "receivable", label: "A receber" }]}
        />
        <div className="flex gap-2">
          <ExportMenu report="bills" query={query} />
          <Button onClick={() => setForm({})}><Plus className="h-4 w-4" /> Nova conta</Button>
        </div>
      </div>

      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card className="flex items-center gap-3 p-4" data-testid="bills-overdue">
          <span className="rounded-lg bg-danger/10 p-2 text-danger"><AlertTriangle className="h-4 w-4" /></span>
          <div><p className="text-xs text-muted">Vencidas ({summary.overdueCount})</p><Money cents={summary.overdue} className="font-semibold" /></div>
        </Card>
        <Card className="flex items-center gap-3 p-4">
          <span className="rounded-lg bg-warning/10 p-2 text-warning"><Clock className="h-4 w-4" /></span>
          <div><p className="text-xs text-muted">Próximos 7 dias ({summary.next7Count})</p><Money cents={summary.next7} className="font-semibold" /></div>
        </Card>
        <Card className="flex items-center gap-3 p-4">
          <span className="rounded-lg bg-primary/10 p-2 text-primary"><CalendarClock className="h-4 w-4" /></span>
          <div><p className="text-xs text-muted">Total pendente</p><Money cents={summary.pending} className="font-semibold" /></div>
        </Card>
      </div>

      <Card>
        <div className="grid grid-cols-1 gap-2 border-b border-border p-3 sm:grid-cols-3 sm:p-4">
          <Select aria-label="Status" value={status} onChange={(e) => set({ status: e.target.value })}>
            <option value="open">Em aberto (pendentes e vencidas)</option>
            <option value="overdue">Vencidas</option>
            <option value="paid">Pagas</option>
            <option value="cancelled">Canceladas</option>
            <option value="all">Todas</option>
          </Select>
          <Input type="date" aria-label="Vencimento de" value={from} onChange={(e) => set({ de: e.target.value })} />
          <Input type="date" aria-label="Vencimento até" value={to} onChange={(e) => set({ ate: e.target.value })} />
        </div>
        {bills.length === 0 ? (
          <EmptyState icon={<CalendarClock className="h-5 w-5" />} title="Nenhuma conta encontrada" description="Cadastre contas a pagar ou receber, únicas ou recorrentes." />
        ) : (
          <Table data-testid="bills-table">
            <THead><tr><Th>Vencimento</Th><Th>Descrição</Th><Th>Categoria</Th><Th>Status</Th><Th className="text-right">Valor</Th><Th className="w-44"><span className="sr-only">Ações</span></Th></tr></THead>
            <tbody>
              {bills.map((b) => {
                const cat = catName(b.category_id);
                return (
                  <Tr key={b.id}>
                    <Td label="Vencimento" className="whitespace-nowrap">
                      <span>
                        {formatDate(b.due_date)}
                        {b.effective_status === "pending" && b.days_until_due <= 7 && (
                          <span className="ml-1 text-xs text-warning">{b.days_until_due === 0 ? "hoje" : `em ${b.days_until_due}d`}</span>
                        )}
                        {b.effective_status === "overdue" && <span className="ml-1 text-xs text-danger">há {-b.days_until_due}d</span>}
                      </span>
                    </Td>
                    <Td className="order-first">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{b.description}</p>
                        {b.recurrence !== "none" && (
                          <p className="flex items-center gap-1 text-xs text-muted"><Repeat className="h-3 w-3" />{RECURRENCE_LABELS[b.recurrence]}</p>
                        )}
                      </div>
                    </Td>
                    <Td label="Categoria">
                      <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: cat?.color ?? "#94a3b8" }} />{cat?.name ?? "Sem categoria"}</span>
                    </Td>
                    <Td label="Status">
                      <Badge tone={statusTone[b.effective_status]}>{BILL_STATUS_LABELS[b.effective_status]}</Badge>
                      {b.status === "paid" && b.paid_at && <span className="text-xs text-muted md:ml-1.5">{formatDate(b.paid_at)}</span>}
                    </Td>
                    <Td label="Valor" className="font-medium md:text-right">
                      <Money cents={b.status === "paid" ? b.paid_amount_cents : b.amount_cents} tone={kind === "payable" ? "expense" : "income"} />
                    </Td>
                    <Td className="justify-end gap-1">
                      {b.status === "pending" && (
                        <Button size="sm" variant="outline" onClick={() => setPaying(b)}>
                          <CheckCircle2 className="h-3.5 w-3.5" /> {verb}
                        </Button>
                      )}
                      <RowMenu label={`Ações para ${b.description}`} items={[
                        { label: "Editar", icon: <Pencil className="h-4 w-4" />, onSelect: () => setForm({ value: b }), hidden: b.status === "cancelled" },
                        { label: "Estornar pagamento", icon: <Undo2 className="h-4 w-4" />, hidden: b.status !== "paid", onSelect: () => setConfirm({
                          title: "Estornar pagamento?", description: "O lançamento gerado será excluído e a conta voltará a ficar pendente.", confirmLabel: "Estornar",
                          action: () => reopenBill(b.id),
                        }) },
                        { label: "Reabrir", icon: <Undo2 className="h-4 w-4" />, hidden: b.status !== "cancelled", onSelect: () => setConfirm({
                          title: "Reabrir conta?", description: "A conta voltará a ficar pendente.", confirmLabel: "Reabrir", danger: false,
                          action: () => reopenBill(b.id),
                        }) },
                        { label: "Cancelar", icon: <Ban className="h-4 w-4" />, hidden: b.status !== "pending", onSelect: () => setConfirm({
                          title: "Cancelar conta?", description: "A conta será marcada como cancelada e não entrará nos totais.", confirmLabel: "Cancelar conta",
                          action: () => cancelBill(b.id),
                        }) },
                        { label: "Encerrar recorrência", icon: <Repeat className="h-4 w-4" />, hidden: b.recurrence === "none", onSelect: () => setConfirm({
                          title: "Encerrar recorrência?", description: "Nenhuma nova ocorrência será gerada. As já criadas permanecem.", confirmLabel: "Encerrar",
                          action: () => stopBillRecurrence(b.id),
                        }) },
                        { label: "Excluir", icon: <Trash2 className="h-4 w-4" />, danger: true, hidden: b.status === "paid", onSelect: () => setConfirm({
                          title: "Excluir conta?", description: `"${b.description}" será excluída.`, confirmLabel: "Excluir",
                          action: () => deleteBill(b.id),
                        }) },
                      ]} />
                    </Td>
                  </Tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>

      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)} title={form?.value ? "Editar conta" : "Nova conta a pagar/receber"}>
        {form && <BillForm initial={form.value} defaultKind={kind} categories={categories} accounts={accounts} today={today} onDone={() => setForm(null)} />}
      </Dialog>
      <Dialog open={!!paying} onOpenChange={(o) => !o && setPaying(null)} title={paying ? `${verb}: ${paying.description}` : ""}>
        {paying && <PayBillForm bill={paying} accounts={accounts} today={today} onDone={() => setPaying(null)} />}
      </Dialog>
      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}
