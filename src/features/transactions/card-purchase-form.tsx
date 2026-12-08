"use client";

import { Controller } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { cardPurchaseSchema, type CardPurchaseInput } from "@/lib/validation/finance";
import { formatCents, formatCentsPlain, parseMoneyToCents } from "@/lib/money";
import { formatDate, formatMonth, isValidISODate } from "@/lib/dates";
import { previewInstallments } from "@/lib/invoice";
import { createCardPurchase, updateCardPurchase } from "@/server/actions/finance";
import { useActionForm } from "../shared/use-action-form";
import type { CardOption, CategoryOption } from "../shared/options";

export interface CardPurchaseValue {
  id: string;
  card_id: string;
  description: string;
  total_amount_cents: number;
  installments: number;
  purchase_date: string;
  category_id: string | null;
  notes: string | null;
}

export function CardPurchaseForm({
  cards,
  categories,
  today,
  initial,
  defaultCardId,
  onDone,
}: {
  cards: CardOption[];
  categories: CategoryOption[];
  today: string;
  initial?: CardPurchaseValue;
  defaultCardId?: string;
  onDone: () => void;
}) {
  const activeCards = cards.filter((c) => !c.is_archived || c.id === initial?.card_id);
  const { form, submit, pending, errors } = useActionForm<CardPurchaseInput>({
    schema: cardPurchaseSchema,
    defaultValues: {
      card_id: initial?.card_id ?? defaultCardId ?? activeCards[0]?.id ?? "",
      description: initial?.description ?? "",
      amount: initial ? formatCentsPlain(initial.total_amount_cents) : "",
      installments: initial?.installments ?? 1,
      purchase_date: initial?.purchase_date ?? today,
      category_id: initial?.category_id ?? "",
      notes: initial?.notes ?? "",
    },
    action: (v) => (initial ? updateCardPurchase({ ...v, id: initial.id }) : createCardPurchase(v)),
    onSuccess: onDone,
  });

  const [cardId, amount, installments, date, currentCategory] = form.watch([
    "card_id", "amount", "installments", "purchase_date", "category_id",
  ]);
  const card = cards.find((c) => c.id === cardId);
  const cents = parseMoneyToCents(String(amount ?? ""));
  const n = Number(installments);
  const preview =
    card && cents && cents > 0 && n >= 1 && n <= 48 && cents >= n && isValidISODate(String(date))
      ? previewInstallments({ totalCents: cents, installments: n, purchaseDate: String(date), closingDay: card.closing_day, dueDay: card.due_day })
      : [];
  const cats = categories.filter((c) => c.type === "expense" && (c.is_active || c.id === currentCategory));

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Field label="Cartão" htmlFor="cp-card" error={errors.card_id?.message}>
        <Select id="cp-card" {...form.register("card_id")}>
          {activeCards.length === 0 && <option value="">Cadastre um cartão primeiro</option>}
          {activeCards.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
      </Field>
      <Field label="Descrição" htmlFor="cp-description" error={errors.description?.message}>
        <Input id="cp-description" maxLength={140} {...form.register("description")} />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Valor total" htmlFor="cp-amount" error={errors.amount?.message} className="col-span-2 sm:col-span-1">
          <Controller control={form.control} name="amount" render={({ field }) => (
            <MoneyInput id="cp-amount" value={String(field.value ?? "")} onChange={field.onChange} onBlur={field.onBlur} invalid={!!errors.amount} />
          )} />
        </Field>
        <Field label="Parcelas" htmlFor="cp-installments" error={errors.installments?.message}>
          <Select id="cp-installments" {...form.register("installments")}>
            {Array.from({ length: 48 }, (_, i) => i + 1).map((i) => (
              <option key={i} value={i}>{i === 1 ? "À vista" : `${i}x`}</option>
            ))}
          </Select>
        </Field>
        <Field label="Data da compra" htmlFor="cp-date" error={errors.purchase_date?.message}>
          <Input id="cp-date" type="date" {...form.register("purchase_date")} />
        </Field>
      </div>
      <Field label="Categoria" htmlFor="cp-category">
        <Select id="cp-category" {...form.register("category_id")}>
          <option value="">Sem categoria</option>
          {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
      </Field>
      {preview.length > 0 && (
        <div className="rounded-lg border border-border bg-surface-2/60 p-3">
          <p className="mb-2 text-xs font-medium text-muted">Prévia das parcelas</p>
          <ul className="max-h-36 space-y-1 overflow-y-auto text-xs" data-testid="installment-preview">
            {preview.map((p) => (
              <li key={p.number} className="flex justify-between gap-2">
                <span>{p.number}/{preview.length} · fatura {formatMonth(p.referenceMonth)} (vence {formatDate(p.dueDate)})</span>
                <span className="tabular font-medium">{formatCents(p.amountCents)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Field label="Observações" htmlFor="cp-notes">
        <Textarea id="cp-notes" rows={2} maxLength={1000} {...form.register("notes")} />
      </Field>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" onClick={onDone}>Cancelar</Button>
        <Button type="submit" loading={pending} disabled={activeCards.length === 0}>{initial ? "Salvar alterações" : "Registrar compra"}</Button>
      </div>
    </form>
  );
}
