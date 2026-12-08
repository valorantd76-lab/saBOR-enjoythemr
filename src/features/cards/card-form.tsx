"use client";

import { Controller } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { ColorPicker } from "@/components/ui/color-picker";
import { creditCardSchema, type CreditCardInput } from "@/lib/validation/finance";
import { formatCentsPlain } from "@/lib/money";
import { createCreditCard, updateCreditCard } from "@/server/actions/finance";
import { useActionForm } from "../shared/use-action-form";
import type { Option } from "../shared/options";
import type { CreditCard } from "@/types/database";

export function CardForm({ initial, accounts, onDone }: { initial?: CreditCard; accounts: Option[]; onDone: () => void }) {
  const { form, submit, pending, errors } = useActionForm<CreditCardInput>({
    schema: creditCardSchema,
    defaultValues: {
      name: initial?.name ?? "",
      brand: initial?.brand ?? "",
      last_digits: initial?.last_digits ?? "",
      limit: initial ? formatCentsPlain(Number(initial.limit_cents)) : "",
      closing_day: initial?.closing_day ?? 1,
      due_day: initial?.due_day ?? 10,
      color: initial?.color ?? "#0f172a",
      default_account_id: initial?.default_account_id ?? "",
    },
    action: (v) => (initial ? updateCreditCard({ ...v, id: initial.id }) : createCreditCard(v)),
    onSuccess: onDone,
  });
  const days = Array.from({ length: 31 }, (_, i) => i + 1);
  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Nome do cartão" htmlFor="cc-name" error={errors.name?.message}>
          <Input id="cc-name" placeholder="Ex.: Visa Platinum" {...form.register("name")} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Bandeira" htmlFor="cc-brand"><Input id="cc-brand" placeholder="Visa" {...form.register("brand")} /></Field>
          <Field label="Final" htmlFor="cc-digits" error={errors.last_digits?.message}>
            <Input id="cc-digits" inputMode="numeric" maxLength={4} placeholder="1234" {...form.register("last_digits")} />
          </Field>
        </div>
      </div>
      <Field label="Limite" htmlFor="cc-limit" error={errors.limit?.message}>
        <Controller control={form.control} name="limit" render={({ field }) => (
          <MoneyInput id="cc-limit" value={String(field.value ?? "")} onChange={field.onChange} onBlur={field.onBlur} invalid={!!errors.limit} />
        )} />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Dia de fechamento" htmlFor="cc-closing" error={errors.closing_day?.message} hint="Compras a partir deste dia vão para a próxima fatura">
          <Select id="cc-closing" {...form.register("closing_day")}>{days.map((d) => <option key={d} value={d}>{d}</option>)}</Select>
        </Field>
        <Field label="Dia de vencimento" htmlFor="cc-due" error={errors.due_day?.message}>
          <Select id="cc-due" {...form.register("due_day")}>{days.map((d) => <option key={d} value={d}>{d}</option>)}</Select>
        </Field>
      </div>
      <Field label="Conta padrão para pagamento" htmlFor="cc-account">
        <Select id="cc-account" {...form.register("default_account_id")}>
          <option value="">Nenhuma</option>
          {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </Select>
      </Field>
      <Field label="Cor" htmlFor="cc-color">
        <Controller control={form.control} name="color" render={({ field }) => <ColorPicker id="cc-color" value={field.value} onChange={field.onChange} />} />
      </Field>
      {initial && <p className="text-xs text-muted">Alterar fechamento/vencimento vale para novas faturas; faturas existentes mantêm suas datas.</p>}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" onClick={onDone}>Cancelar</Button>
        <Button type="submit" loading={pending}>{initial ? "Salvar" : "Cadastrar cartão"}</Button>
      </div>
    </form>
  );
}
