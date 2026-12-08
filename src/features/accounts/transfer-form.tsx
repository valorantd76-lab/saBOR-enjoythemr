"use client";

import { Controller } from "react-hook-form";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { transferSchema, type TransferInput } from "@/lib/validation/finance";
import { formatCentsPlain } from "@/lib/money";
import { createTransfer, updateTransfer } from "@/server/actions/finance";
import { useActionForm } from "../shared/use-action-form";
import type { Option } from "../shared/options";
import type { Transfer } from "@/types/database";

export function TransferForm({ accounts, today, initial, onDone }: { accounts: Option[]; today: string; initial?: Transfer; onDone: () => void }) {
  const { form, submit, pending, errors } = useActionForm<TransferInput>({
    schema: transferSchema,
    defaultValues: {
      from_account_id: initial?.from_account_id ?? accounts[0]?.id ?? "",
      to_account_id: initial?.to_account_id ?? accounts[1]?.id ?? "",
      amount: initial ? formatCentsPlain(Number(initial.amount_cents)) : "",
      date: initial?.date ?? today,
      description: initial?.description ?? "",
    },
    action: (v) => (initial ? updateTransfer({ ...v, id: initial.id }) : createTransfer(v)),
    onSuccess: onDone,
  });
  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <p className="rounded-lg bg-surface-2 px-3 py-2 text-xs text-muted">
        Transferências entre suas contas não contam como receita nem despesa.
      </p>
      <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[1fr_auto_1fr]">
        <Field label="De" htmlFor="tr-from" error={errors.from_account_id?.message}>
          <Select id="tr-from" {...form.register("from_account_id")}>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </Select>
        </Field>
        <ArrowRight className="mx-auto mb-2.5 hidden h-4 w-4 text-muted sm:block" />
        <Field label="Para" htmlFor="tr-to" error={errors.to_account_id?.message}>
          <Select id="tr-to" {...form.register("to_account_id")}>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </Select>
        </Field>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Valor" htmlFor="tr-amount" error={errors.amount?.message}>
          <Controller control={form.control} name="amount" render={({ field }) => (
            <MoneyInput id="tr-amount" value={String(field.value ?? "")} onChange={field.onChange} onBlur={field.onBlur} invalid={!!errors.amount} />
          )} />
        </Field>
        <Field label="Data" htmlFor="tr-date" error={errors.date?.message}>
          <Input id="tr-date" type="date" {...form.register("date")} />
        </Field>
      </div>
      <Field label="Descrição (opcional)" htmlFor="tr-desc">
        <Input id="tr-desc" maxLength={140} {...form.register("description")} />
      </Field>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" onClick={onDone}>Cancelar</Button>
        <Button type="submit" loading={pending} disabled={accounts.length < 2}>{initial ? "Salvar" : "Transferir"}</Button>
      </div>
    </form>
  );
}
