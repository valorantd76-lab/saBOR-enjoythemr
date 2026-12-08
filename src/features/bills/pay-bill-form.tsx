"use client";

import { Controller } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { payBillSchema, type PayBillInput } from "@/lib/validation/finance";
import { PAYMENT_METHOD_LABELS } from "@/lib/labels";
import { formatCentsPlain } from "@/lib/money";
import { payBill } from "@/server/actions/finance";
import { useActionForm } from "../shared/use-action-form";
import type { Option } from "../shared/options";
import type { BillView } from "@/types/database";

export function PayBillForm({ bill, accounts, today, onDone }: { bill: BillView; accounts: Option[]; today: string; onDone: () => void }) {
  const { form, submit, pending, errors } = useActionForm<PayBillInput>({
    schema: payBillSchema,
    defaultValues: {
      bill_id: bill.id,
      account_id: bill.account_id && accounts.some((a) => a.id === bill.account_id) ? bill.account_id : accounts[0]?.id ?? "",
      amount: formatCentsPlain(Number(bill.amount_cents)),
      paid_date: today,
      payment_method: "",
    },
    action: payBill,
    onSuccess: onDone,
  });
  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <p className="text-sm text-muted">
        Será criado um lançamento de {bill.kind === "payable" ? "despesa" : "receita"} efetivado na conta escolhida.
      </p>
      <Field label="Conta" htmlFor="pb-acc" error={errors.account_id?.message}>
        <Select id="pb-acc" {...form.register("account_id")}>
          {accounts.length === 0 && <option value="">Cadastre uma conta</option>}
          {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </Select>
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Valor pago" htmlFor="pb-amount" error={errors.amount?.message} hint="Ajuste se houve juros ou desconto">
          <Controller control={form.control} name="amount" render={({ field }) => (
            <MoneyInput id="pb-amount" value={String(field.value ?? "")} onChange={field.onChange} onBlur={field.onBlur} invalid={!!errors.amount} />
          )} />
        </Field>
        <Field label="Data" htmlFor="pb-date" error={errors.paid_date?.message}>
          <Input id="pb-date" type="date" {...form.register("paid_date")} />
        </Field>
      </div>
      <Field label="Forma de pagamento" htmlFor="pb-method">
        <Select id="pb-method" {...form.register("payment_method")}>
          <option value="">Não informada</option>
          {Object.entries(PAYMENT_METHOD_LABELS).filter(([k]) => k !== "credit_card").map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </Select>
      </Field>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" onClick={onDone}>Cancelar</Button>
        <Button type="submit" loading={pending} disabled={accounts.length === 0}>{bill.kind === "payable" ? "Confirmar pagamento" : "Confirmar recebimento"}</Button>
      </div>
    </form>
  );
}
