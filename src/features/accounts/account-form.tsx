"use client";

import { Controller } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { ColorPicker } from "@/components/ui/color-picker";
import { bankAccountSchema, type BankAccountInput } from "@/lib/validation/finance";
import { ACCOUNT_TYPE_LABELS } from "@/lib/labels";
import { formatCentsPlain } from "@/lib/money";
import { createBankAccount, updateBankAccount } from "@/server/actions/finance";
import { useActionForm } from "../shared/use-action-form";
import type { BankAccount } from "@/types/database";

export function AccountForm({ initial, onDone }: { initial?: BankAccount; onDone: () => void }) {
  const { form, submit, pending, errors } = useActionForm<BankAccountInput>({
    schema: bankAccountSchema,
    defaultValues: {
      name: initial?.name ?? "",
      bank: initial?.bank ?? "",
      type: initial?.type ?? "checking",
      initial_balance: initial ? formatCentsPlain(Number(initial.initial_balance_cents)) : "0,00",
      color: initial?.color ?? "#6366f1",
    },
    action: (v) => (initial ? updateBankAccount({ ...v, id: initial.id }) : createBankAccount(v)),
    onSuccess: onDone,
  });
  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Nome da conta" htmlFor="acc-name" error={errors.name?.message}>
          <Input id="acc-name" placeholder="Ex.: Conta principal" {...form.register("name")} />
        </Field>
        <Field label="Banco" htmlFor="acc-bank" error={errors.bank?.message}>
          <Input id="acc-bank" placeholder="Ex.: Nubank" {...form.register("bank")} />
        </Field>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Tipo" htmlFor="acc-type">
          <Select id="acc-type" {...form.register("type")}>
            {Object.entries(ACCOUNT_TYPE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </Select>
        </Field>
        <Field label="Saldo inicial" htmlFor="acc-initial" error={errors.initial_balance?.message} hint="Saldo na data de início do controle">
          <Controller control={form.control} name="initial_balance" render={({ field }) => (
            <MoneyInput id="acc-initial" allowNegative value={String(field.value ?? "")} onChange={field.onChange} onBlur={field.onBlur} />
          )} />
        </Field>
      </div>
      <Field label="Cor de identificação" htmlFor="acc-color">
        <Controller control={form.control} name="color" render={({ field }) => <ColorPicker id="acc-color" value={field.value} onChange={field.onChange} />} />
      </Field>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" onClick={onDone}>Cancelar</Button>
        <Button type="submit" loading={pending}>{initial ? "Salvar" : "Criar conta"}</Button>
      </div>
    </form>
  );
}
