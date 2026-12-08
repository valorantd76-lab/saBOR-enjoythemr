"use client";

import { Controller } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { billSchema, type BillInput } from "@/lib/validation/finance";
import { RECURRENCE_LABELS } from "@/lib/labels";
import { formatCentsPlain } from "@/lib/money";
import { createBill, updateBill } from "@/server/actions/finance";
import { useActionForm } from "../shared/use-action-form";
import { Segmented } from "../shared/segmented";
import type { CategoryOption, Option } from "../shared/options";
import type { BillView } from "@/types/database";

export function BillForm({ initial, defaultKind, categories, accounts, today, onDone }: {
  initial?: BillView; defaultKind: "payable" | "receivable"; categories: CategoryOption[]; accounts: Option[]; today: string; onDone: () => void;
}) {
  const paid = initial?.status === "paid";
  const { form, submit, pending, errors } = useActionForm<BillInput>({
    schema: billSchema,
    defaultValues: {
      kind: initial?.kind ?? defaultKind,
      description: initial?.description ?? "",
      amount: initial ? formatCentsPlain(Number(initial.amount_cents)) : "",
      due_date: initial?.due_date ?? today,
      category_id: initial?.category_id ?? "",
      account_id: initial?.account_id ?? "",
      recurrence: initial?.recurrence ?? "none",
      recurrence_end_date: initial?.recurrence_end_date ?? "",
      reminder_days_before: initial?.reminder_days_before ?? 3,
      notes: initial?.notes ?? "",
    },
    action: (v) => (initial ? updateBill({ ...v, id: initial.id }) : createBill(v)),
    onSuccess: onDone,
  });
  const kind = form.watch("kind");
  const recurrence = form.watch("recurrence");
  const currentCat = form.watch("category_id");
  const cats = categories.filter((c) => c.type === (kind === "receivable" ? "income" : "expense") && (c.is_active || c.id === currentCat));

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      {!initial && (
        <Controller control={form.control} name="kind" render={({ field }) => (
          <Segmented value={field.value as "payable" | "receivable"} onChange={(v) => { field.onChange(v); form.setValue("category_id", ""); }}
            options={[{ value: "payable", label: "A pagar", activeClass: "text-danger" }, { value: "receivable", label: "A receber", activeClass: "text-success" }]} />
        )} />
      )}
      {paid && <p className="rounded-lg bg-surface-2 px-3 py-2 text-xs text-muted">Conta já paga: estorne o pagamento para alterar valor, vencimento ou recorrência.</p>}
      <Field label="Descrição" htmlFor="bill-desc" error={errors.description?.message}>
        <Input id="bill-desc" maxLength={140} placeholder={kind === "payable" ? "Ex.: Aluguel" : "Ex.: Cliente X"} {...form.register("description")} />
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Valor" htmlFor="bill-amount" error={errors.amount?.message}>
          <Controller control={form.control} name="amount" render={({ field }) => (
            <MoneyInput id="bill-amount" value={String(field.value ?? "")} onChange={field.onChange} onBlur={field.onBlur} invalid={!!errors.amount} />
          )} />
        </Field>
        <Field label="Vencimento" htmlFor="bill-due" error={errors.due_date?.message}>
          <Input id="bill-due" type="date" {...form.register("due_date")} disabled={paid} />
        </Field>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Categoria" htmlFor="bill-cat">
          <Select id="bill-cat" {...form.register("category_id")}>
            <option value="">Sem categoria</option>
            {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </Field>
        <Field label="Conta prevista" htmlFor="bill-acc">
          <Select id="bill-acc" {...form.register("account_id")} disabled={paid}>
            <option value="">Definir no pagamento</option>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </Select>
        </Field>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Field label="Recorrência" htmlFor="bill-rec">
          <Select id="bill-rec" {...form.register("recurrence")} disabled={paid}>
            {Object.entries(RECURRENCE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </Select>
        </Field>
        {recurrence !== "none" && (
          <Field label="Repetir até" htmlFor="bill-rec-end" error={errors.recurrence_end_date?.message} hint="Vazio = sem fim">
            <Input id="bill-rec-end" type="date" {...form.register("recurrence_end_date")} disabled={paid} />
          </Field>
        )}
        <Field label="Lembrar (dias antes)" htmlFor="bill-remind" error={errors.reminder_days_before?.message}>
          <Input id="bill-remind" type="number" min={0} max={60} {...form.register("reminder_days_before")} />
        </Field>
      </div>
      <Field label="Observações" htmlFor="bill-notes"><Textarea id="bill-notes" rows={2} maxLength={1000} {...form.register("notes")} /></Field>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" onClick={onDone}>Cancelar</Button>
        <Button type="submit" loading={pending}>{initial ? "Salvar" : "Cadastrar"}</Button>
      </div>
    </form>
  );
}
