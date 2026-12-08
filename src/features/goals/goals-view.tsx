"use client";

import { useState } from "react";
import { Controller } from "react-hook-form";
import { CalendarDays, Minus, Pencil, Plus, Target, Trash2, History } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { ColorPicker } from "@/components/ui/color-picker";
import { Badge } from "@/components/ui/badge";
import { EmptyState, Money, Progress } from "@/components/ui/misc";
import { ConfirmDialog, type ConfirmState } from "@/components/ui/confirm-dialog";
import { goalContributionSchema, goalSchema, type GoalContributionInput, type GoalInput } from "@/lib/validation/finance";
import { diffDays, formatDate } from "@/lib/dates";
import { formatCents, formatCentsPlain, parseMoneyToCents } from "@/lib/money";
import { addGoalContribution, createGoal, deleteGoal, deleteGoalContribution, updateGoal } from "@/server/actions/finance";
import type { GoalContribution, GoalView } from "@/types/database";
import { useActionForm } from "../shared/use-action-form";
import { Segmented } from "../shared/segmented";
import { RowMenu } from "../shared/row-menu";

function GoalForm({ initial, onDone }: { initial?: GoalView; onDone: () => void }) {
  const { form, submit, pending, errors } = useActionForm<GoalInput>({
    schema: goalSchema,
    defaultValues: {
      name: initial?.name ?? "",
      target: initial ? formatCentsPlain(Number(initial.target_cents)) : "",
      deadline: initial?.deadline ?? "",
      color: initial?.color ?? "#10b981",
      notes: initial?.notes ?? "",
    },
    action: (v) => (initial ? updateGoal({ ...v, id: initial.id }) : createGoal(v)),
    onSuccess: onDone,
  });
  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Field label="Nome da meta" htmlFor="goal-name" error={errors.name?.message}>
        <Input id="goal-name" placeholder="Ex.: Reserva de emergência" {...form.register("name")} />
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Valor desejado" htmlFor="goal-target" error={errors.target?.message}>
          <Controller control={form.control} name="target" render={({ field }) => (
            <MoneyInput id="goal-target" value={String(field.value ?? "")} onChange={field.onChange} onBlur={field.onBlur} invalid={!!errors.target} />
          )} />
        </Field>
        <Field label="Prazo" htmlFor="goal-deadline" error={errors.deadline?.message}>
          <Input id="goal-deadline" type="date" {...form.register("deadline")} />
        </Field>
      </div>
      <Field label="Cor" htmlFor="goal-color">
        <Controller control={form.control} name="color" render={({ field }) => <ColorPicker id="goal-color" value={field.value} onChange={field.onChange} />} />
      </Field>
      <Field label="Observações" htmlFor="goal-notes"><Textarea id="goal-notes" rows={2} {...form.register("notes")} /></Field>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" onClick={onDone}>Cancelar</Button>
        <Button type="submit" loading={pending}>{initial ? "Salvar" : "Criar meta"}</Button>
      </div>
    </form>
  );
}

function ContributionForm({ goal, today, onDone }: { goal: GoalView; today: string; onDone: () => void }) {
  const [dir, setDir] = useState<"in" | "out">("in");
  const { form, submit, pending, errors } = useActionForm<GoalContributionInput>({
    schema: goalContributionSchema,
    defaultValues: { goal_id: goal.id, amount: "", date: today, notes: "" },
    action: (v) => {
      const cents = parseMoneyToCents(String(v.amount)) ?? 0;
      return addGoalContribution({ ...v, amount: formatCentsPlain(dir === "out" ? -Math.abs(cents) : Math.abs(cents)) });
    },
    onSuccess: onDone,
  });
  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Segmented value={dir} onChange={setDir} options={[{ value: "in", label: "Aporte" }, { value: "out", label: "Retirada" }]} />
      <div className="grid grid-cols-2 gap-4">
        <Field label="Valor" htmlFor="gc-amount" error={errors.amount?.message}>
          <Controller control={form.control} name="amount" render={({ field }) => (
            <MoneyInput id="gc-amount" value={String(field.value ?? "")} onChange={field.onChange} onBlur={field.onBlur} invalid={!!errors.amount} />
          )} />
        </Field>
        <Field label="Data" htmlFor="gc-date" error={errors.date?.message}><Input id="gc-date" type="date" {...form.register("date")} /></Field>
      </div>
      <Field label="Observação" htmlFor="gc-notes"><Input id="gc-notes" maxLength={300} {...form.register("notes")} /></Field>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" onClick={onDone}>Cancelar</Button>
        <Button type="submit" loading={pending}>Registrar</Button>
      </div>
    </form>
  );
}

export function GoalsView({ goals, contributions, today }: { goals: GoalView[]; contributions: GoalContribution[]; today: string }) {
  const [dialog, setDialog] = useState<{ value?: GoalView } | null>(null);
  const [contrib, setContrib] = useState<GoalView | null>(null);
  const [history, setHistory] = useState<GoalView | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState>(null);

  return (
    <>
      <div className="mb-4 flex justify-end">
        <Button onClick={() => setDialog({})}><Plus className="h-4 w-4" /> Nova meta</Button>
      </div>
      {goals.length === 0 ? (
        <Card><EmptyState icon={<Target className="h-5 w-5" />} title="Nenhuma meta criada" description="Defina objetivos, acompanhe aportes e veja o progresso até o prazo." /></Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {goals.map((g) => {
            const saved = Number(g.saved_cents);
            const target = Number(g.target_cents);
            const pct = target > 0 ? (saved / target) * 100 : 0;
            const remaining = Math.max(0, target - saved);
            const daysLeft = g.deadline ? diffDays(g.deadline, today) : null;
            const monthsLeft = daysLeft !== null && daysLeft > 0 ? Math.max(1, Math.ceil(daysLeft / 30.44)) : null;
            return (
              <Card key={g.id} className="p-4" data-testid="goal-card">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg" style={{ background: `color-mix(in oklab, ${g.color} 15%, transparent)`, color: g.color }}>
                      <Target className="h-4 w-4" />
                    </span>
                    <p className="truncate font-medium">{g.name}</p>
                  </div>
                  <RowMenu label={`Ações para ${g.name}`} items={[
                    { label: "Histórico", icon: <History className="h-4 w-4" />, onSelect: () => setHistory(g) },
                    { label: "Editar", icon: <Pencil className="h-4 w-4" />, onSelect: () => setDialog({ value: g }) },
                    { label: "Excluir", icon: <Trash2 className="h-4 w-4" />, danger: true, onSelect: () => setConfirm({
                      title: "Excluir meta?", description: `A meta "${g.name}" e seus aportes serão excluídos.`, confirmLabel: "Excluir", action: () => deleteGoal(g.id),
                    }) },
                  ]} />
                </div>
                <div className="mt-4 flex items-baseline justify-between gap-2">
                  <Money cents={saved} className="text-xl font-semibold" />
                  <span className="text-sm text-muted">de {formatCents(target)}</span>
                </div>
                <Progress className="mt-2" value={pct} color={g.color} label={`Progresso de ${g.name}`} />
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                  <span className="font-medium text-foreground">{pct.toFixed(0)}%</span>
                  {pct >= 100 ? <Badge tone="success">Meta atingida</Badge> : <span>Faltam {formatCents(remaining)}</span>}
                </div>
                {g.deadline && (
                  <p className="mt-3 flex items-center gap-1.5 border-t border-border pt-3 text-xs text-muted">
                    <CalendarDays className="h-3.5 w-3.5" /> Prazo {formatDate(g.deadline)}
                    {pct < 100 && (daysLeft !== null && daysLeft < 0 ? <span className="text-danger"> · prazo vencido</span> : monthsLeft ? <span> · {formatCents(Math.ceil(remaining / monthsLeft))}/mês</span> : null)}
                  </p>
                )}
                <div className="mt-3 flex gap-2">
                  <Button size="sm" variant="outline" className="flex-1" onClick={() => setContrib(g)}><Plus className="h-3.5 w-3.5" /><Minus className="-ml-1 h-3.5 w-3.5" /> Movimentar</Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}
      <Dialog open={!!dialog} onOpenChange={(o) => !o && setDialog(null)} title={dialog?.value ? "Editar meta" : "Nova meta"}>
        {dialog && <GoalForm initial={dialog.value} onDone={() => setDialog(null)} />}
      </Dialog>
      <Dialog open={!!contrib} onOpenChange={(o) => !o && setContrib(null)} title={contrib ? `Movimentar: ${contrib.name}` : ""}>
        {contrib && <ContributionForm goal={contrib} today={today} onDone={() => setContrib(null)} />}
      </Dialog>
      <Dialog open={!!history} onOpenChange={(o) => !o && setHistory(null)} title={history ? `Histórico: ${history.name}` : ""} size="sm">
        {history && (() => {
          const list = contributions.filter((c) => c.goal_id === history.id);
          return list.length === 0 ? <p className="text-sm text-muted">Nenhuma movimentação.</p> : (
            <ul className="divide-y divide-border">
              {list.map((c) => (
                <li key={c.id} className="flex items-center gap-2 py-2 text-sm">
                  <span className="text-muted">{formatDate(c.date)}</span>
                  <span className="min-w-0 flex-1 truncate">{c.notes ?? (Number(c.amount_cents) > 0 ? "Aporte" : "Retirada")}</span>
                  <Money cents={c.amount_cents} tone="auto" signed />
                  <button className="rounded p-1 text-muted hover:text-danger" aria-label="Remover movimentação"
                    onClick={() => setConfirm({ title: "Remover movimentação?", description: "O valor acumulado será recalculado.", confirmLabel: "Remover", action: () => deleteGoalContribution(c.id) })}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          );
        })()}
      </Dialog>
      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}
