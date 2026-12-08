"use client";

import { Controller } from "react-hook-form";
import { Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { transactionSchema, type TransactionInput } from "@/lib/validation/finance";
import { PAYMENT_METHOD_LABELS } from "@/lib/labels";
import { formatCentsPlain } from "@/lib/money";
import { createTransaction, updateTransaction } from "@/server/actions/finance";
import { useActionForm } from "../shared/use-action-form";
import { Segmented } from "../shared/segmented";
import type { CategoryOption, Option } from "../shared/options";

export interface TransactionFormValue {
  id?: string;
  type: "income" | "expense";
  description: string;
  amount_cents: number;
  date: string;
  category_id: string | null;
  account_id: string | null;
  status: "paid" | "pending";
  payment_method: string | null;
  notes: string | null;
  /** lançamento controlado por cartão ou conta a pagar */
  locked?: "card" | "bill" | null;
}

export function TransactionForm({
  initial,
  categories,
  accounts,
  today,
  onDone,
}: {
  initial?: TransactionFormValue;
  categories: CategoryOption[];
  accounts: Option[];
  today: string;
  onDone: () => void;
}) {
  const locked = initial?.locked ?? null;
  const { form, submit, pending, errors } = useActionForm<TransactionInput & { id?: string }>({
    schema: transactionSchema,
    defaultValues: {
      type: initial?.type ?? "expense",
      description: initial?.description ?? "",
      amount: initial ? formatCentsPlain(initial.amount_cents) : "",
      date: initial?.date ?? today,
      category_id: initial?.category_id ?? "",
      account_id: initial?.account_id ?? accounts[0]?.id ?? "",
      status: initial?.status ?? "paid",
      payment_method: (initial?.payment_method ?? "") as TransactionInput["payment_method"],
      notes: initial?.notes ?? "",
    },
    action: (v) => (initial?.id ? updateTransaction({ ...v, id: initial.id }) : createTransaction(v)),
    onSuccess: onDone,
  });
  const type = form.watch("type");
  const currentCategory = form.watch("category_id");
  const cats = categories.filter((c) => c.type === type && (c.is_active || c.id === currentCategory));

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      {locked && (
        <div className="flex gap-2 rounded-lg border border-border bg-surface-2 p-3 text-xs text-muted">
          <Info className="h-4 w-4 shrink-0" />
          {locked === "card"
            ? "Parcela de compra no cartão: valor, data e conta são definidos pela compra. Edite a compra no módulo de cartões."
            : "Lançamento gerado por conta a pagar/receber: para alterar valor ou data, estorne o pagamento na conta."}
        </div>
      )}
      {!locked && (
        <Controller
          control={form.control}
          name="type"
          render={({ field }) => (
            <Segmented
              value={field.value as "income" | "expense"}
              onChange={(v) => {
                field.onChange(v);
                form.setValue("category_id", "");
              }}
              options={[
                { value: "expense", label: "Despesa", activeClass: "text-danger" },
                { value: "income", label: "Receita", activeClass: "text-success" },
              ]}
            />
          )}
        />
      )}
      <Field label="Descrição" htmlFor="tx-description" error={errors.description?.message}>
        <Input id="tx-description" maxLength={140} {...form.register("description")} aria-invalid={!!errors.description} />
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Valor" htmlFor="tx-amount" error={errors.amount?.message}>
          <Controller
            control={form.control}
            name="amount"
            render={({ field }) => (
              <MoneyInput id="tx-amount" value={String(field.value ?? "")} onChange={field.onChange} onBlur={field.onBlur} invalid={!!errors.amount} name={field.name} />
            )}
          />
        </Field>
        <Field label="Data" htmlFor="tx-date" error={errors.date?.message}>
          <Input id="tx-date" type="date" {...form.register("date")} disabled={!!locked} />
        </Field>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Categoria" htmlFor="tx-category" error={errors.category_id?.message}>
          <Select id="tx-category" {...form.register("category_id")}>
            <option value="">Sem categoria</option>
            {cats.map((c) => (
              <option key={c.id} value={c.id}>{c.name}{c.is_active ? "" : " (inativa)"}</option>
            ))}
          </Select>
        </Field>
        {locked !== "card" && (
          <Field label="Conta" htmlFor="tx-account" error={errors.account_id?.message}>
            <Select id="tx-account" {...form.register("account_id")} disabled={!!locked}>
              {accounts.length === 0 && <option value="">Cadastre uma conta primeiro</option>}
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </Select>
          </Field>
        )}
      </div>
      {!locked && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Status" htmlFor="tx-status" hint="Pendentes não alteram o saldo atual">
            <Select id="tx-status" {...form.register("status")}>
              <option value="paid">Efetivado</option>
              <option value="pending">Pendente</option>
            </Select>
          </Field>
          <Field label="Forma de pagamento" htmlFor="tx-method">
            <Select id="tx-method" {...form.register("payment_method")}>
              <option value="">Não informada</option>
              {Object.entries(PAYMENT_METHOD_LABELS)
                .filter(([k]) => k !== "credit_card")
                .map(([k, l]) => (
                  <option key={k} value={k}>{l}</option>
                ))}
            </Select>
          </Field>
        </div>
      )}
      <Field label="Observações" htmlFor="tx-notes" error={errors.notes?.message}>
        <Textarea id="tx-notes" rows={2} maxLength={1000} {...form.register("notes")} />
      </Field>
      <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
        <Button variant="outline" onClick={onDone}>Cancelar</Button>
        <Button type="submit" loading={pending} disabled={!locked && accounts.length === 0}>
          {initial?.id ? "Salvar alterações" : "Adicionar"}
        </Button>
      </div>
    </form>
  );
}
