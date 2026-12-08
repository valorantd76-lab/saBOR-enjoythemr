"use client";

import { Controller } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { invoicePaymentSchema, type InvoicePaymentInput } from "@/lib/validation/finance";
import { formatCents, formatCentsPlain } from "@/lib/money";
import { payInvoice } from "@/server/actions/finance";
import { useActionForm } from "../shared/use-action-form";
import type { Option } from "../shared/options";

export function InvoicePaymentForm({ invoiceId, remaining, accounts, defaultAccountId, today, onDone }: {
  invoiceId: string; remaining: number; accounts: Option[]; defaultAccountId: string | null; today: string; onDone: () => void;
}) {
  const { form, submit, pending, errors } = useActionForm<InvoicePaymentInput>({
    schema: invoicePaymentSchema,
    defaultValues: {
      invoice_id: invoiceId,
      account_id: defaultAccountId && accounts.some((a) => a.id === defaultAccountId) ? defaultAccountId : accounts[0]?.id ?? "",
      amount: formatCentsPlain(remaining),
      payment_date: today,
      notes: "",
    },
    action: payInvoice,
    onSuccess: onDone,
  });
  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <p className="rounded-lg bg-surface-2 px-3 py-2 text-xs text-muted">
        O pagamento debita a conta escolhida, mas não gera nova despesa: as compras já foram contabilizadas. Saldo em aberto: <strong className="text-foreground">{formatCents(remaining)}</strong>.
      </p>
      <Field label="Pagar com a conta" htmlFor="ip-account" error={errors.account_id?.message}>
        <Select id="ip-account" {...form.register("account_id")}>
          {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </Select>
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Valor" htmlFor="ip-amount" error={errors.amount?.message} hint="Pagamento parcial é permitido">
          <Controller control={form.control} name="amount" render={({ field }) => (
            <MoneyInput id="ip-amount" value={String(field.value ?? "")} onChange={field.onChange} onBlur={field.onBlur} invalid={!!errors.amount} />
          )} />
        </Field>
        <Field label="Data do pagamento" htmlFor="ip-date" error={errors.payment_date?.message}>
          <Input id="ip-date" type="date" {...form.register("payment_date")} />
        </Field>
      </div>
      <Field label="Observações" htmlFor="ip-notes"><Input id="ip-notes" maxLength={500} {...form.register("notes")} /></Field>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" onClick={onDone}>Cancelar</Button>
        <Button type="submit" loading={pending} disabled={accounts.length === 0}>Registrar pagamento</Button>
      </div>
    </form>
  );
}
