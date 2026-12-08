"use client";

import { useState } from "react";
import { Controller } from "react-hook-form";
import { AlertTriangle, ChevronLeft, ChevronRight, Copy, PiggyBank, Plus, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { EmptyState, Money, Progress } from "@/components/ui/misc";
import { ConfirmDialog, type ConfirmState } from "@/components/ui/confirm-dialog";
import { budgetSchema, type BudgetInput } from "@/lib/validation/finance";
import { addMonths, formatMonth } from "@/lib/dates";
import { formatCents, formatCentsPlain } from "@/lib/money";
import { copyBudgets, deleteBudget, upsertBudget } from "@/server/actions/finance";
import type { BudgetProgress } from "@/types/database";
import { useActionForm } from "../shared/use-action-form";
import { useUrlState } from "../shared/url-state";
import { RowMenu } from "../shared/row-menu";
import type { CategoryOption } from "../shared/options";

function BudgetForm({ month, initial, categories, onDone }: { month: string; initial?: BudgetProgress; categories: CategoryOption[]; onDone: () => void }) {
  const { form, submit, pending, errors } = useActionForm<BudgetInput>({
    schema: budgetSchema,
    defaultValues: {
      category_id: initial?.category_id ?? "",
      month,
      amount: initial ? formatCentsPlain(Number(initial.amount_cents)) : "",
      alert_threshold: initial?.alert_threshold ?? 80,
    },
    action: upsertBudget,
    onSuccess: onDone,
  });
  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Field label="Categoria" htmlFor="bu-cat" hint="Deixe em branco para um orçamento geral do mês">
        <Select id="bu-cat" {...form.register("category_id")} disabled={!!initial}>
          <option value="">Orçamento geral (todas as despesas)</option>
          {categories.filter((c) => c.type === "expense" && c.is_active).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Limite mensal" htmlFor="bu-amount" error={errors.amount?.message}>
          <Controller control={form.control} name="amount" render={({ field }) => (
            <MoneyInput id="bu-amount" value={String(field.value ?? "")} onChange={field.onChange} onBlur={field.onBlur} invalid={!!errors.amount} />
          )} />
        </Field>
        <Field label="Alertar em (%)" htmlFor="bu-alert" error={errors.alert_threshold?.message}>
          <Input id="bu-alert" type="number" min={1} max={100} {...form.register("alert_threshold")} />
        </Field>
      </div>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" onClick={onDone}>Cancelar</Button>
        <Button type="submit" loading={pending}>Salvar</Button>
      </div>
    </form>
  );
}

export function BudgetsView({ month, rows, categories }: { month: string; rows: BudgetProgress[]; categories: CategoryOption[] }) {
  const { set } = useUrlState();
  const [dialog, setDialog] = useState<{ value?: BudgetProgress } | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState>(null);
  const totalBudget = rows.filter((r) => r.category_id).reduce((s, r) => s + Number(r.amount_cents), 0);
  const totalSpent = rows.filter((r) => r.category_id).reduce((s, r) => s + Number(r.spent_cents), 0);

  return (
    <>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" onClick={() => set({ mes: addMonths(month, -1) })} aria-label="Mês anterior"><ChevronLeft className="h-4 w-4" /></Button>
          <p className="min-w-40 text-center font-medium">{formatMonth(month, true)}</p>
          <Button variant="ghost" size="icon" onClick={() => set({ mes: addMonths(month, 1) })} aria-label="Próximo mês"><ChevronRight className="h-4 w-4" /></Button>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setConfirm({
            title: "Copiar orçamentos do mês anterior?", danger: false, confirmLabel: "Copiar",
            description: `Os orçamentos de ${formatMonth(addMonths(month, -1), true)} serão copiados para ${formatMonth(month, true)} (os existentes são mantidos).`,
            action: () => copyBudgets(addMonths(month, -1), month),
          })}><Copy className="h-4 w-4" /> Copiar anterior</Button>
          <Button onClick={() => setDialog({})}><Plus className="h-4 w-4" /> Novo orçamento</Button>
        </div>
      </div>

      {rows.length === 0 ? (
        <Card><EmptyState icon={<PiggyBank className="h-5 w-5" />} title="Nenhum orçamento neste mês" description="Defina limites por categoria e acompanhe seus gastos com alertas." /></Card>
      ) : (
        <>
          {totalBudget > 0 && (
            <Card className="mb-4 p-4 sm:p-5">
              <div className="mb-2 flex flex-wrap justify-between gap-2 text-sm">
                <span className="text-muted">Total orçado por categoria</span>
                <span><Money cents={totalSpent} className="font-semibold" /> <span className="text-muted">de {formatCents(totalBudget)}</span></span>
              </div>
              <Progress value={(totalSpent / totalBudget) * 100} label="Total do orçamento" />
            </Card>
          )}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3" data-testid="budgets-grid">
            {rows.map((r) => {
              const pct = Number(r.percent);
              const over = pct >= 100;
              const alert = pct >= r.alert_threshold;
              return (
                <Card key={r.budget_id} className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: r.color }} />
                      <p className="truncate font-medium">{r.category_name}</p>
                    </div>
                    <RowMenu items={[
                      { label: "Editar", icon: <Pencil className="h-4 w-4" />, onSelect: () => setDialog({ value: r }) },
                      { label: "Remover", icon: <Trash2 className="h-4 w-4" />, danger: true, onSelect: () => setConfirm({
                        title: "Remover orçamento?", description: `O orçamento de ${r.category_name} neste mês será removido.`, confirmLabel: "Remover",
                        action: () => deleteBudget(r.budget_id),
                      }) },
                    ]} />
                  </div>
                  <div className="mt-3 flex items-baseline justify-between gap-2 text-sm">
                    <Money cents={r.spent_cents} className="text-lg font-semibold" />
                    <span className="text-muted">de {formatCents(r.amount_cents)}</span>
                  </div>
                  <Progress className="mt-2" value={pct} label={`Orçamento ${r.category_name}`} color={over ? "var(--danger)" : alert ? "var(--warning)" : "var(--success)"} />
                  <div className="mt-2 flex items-center justify-between text-xs">
                    <span className={over ? "font-medium text-danger" : alert ? "font-medium text-warning" : "text-muted"}>
                      {(over || alert) && <AlertTriangle className="mr-1 inline h-3.5 w-3.5" />}
                      {pct.toFixed(0)}% utilizado{over ? " — limite excedido" : alert ? " — atenção" : ""}
                    </span>
                    <span className="text-muted">
                      {Number(r.amount_cents) - Number(r.spent_cents) >= 0 ? `Resta ${formatCents(Number(r.amount_cents) - Number(r.spent_cents))}` : `Excedeu ${formatCents(Number(r.spent_cents) - Number(r.amount_cents))}`}
                    </span>
                  </div>
                </Card>
              );
            })}
          </div>
        </>
      )}
      <Dialog open={!!dialog} onOpenChange={(o) => !o && setDialog(null)} title={dialog?.value ? "Editar orçamento" : "Novo orçamento"} description={formatMonth(month, true)}>
        {dialog && <BudgetForm month={month} initial={dialog.value} categories={categories} onDone={() => setDialog(null)} />}
      </Dialog>
      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}
