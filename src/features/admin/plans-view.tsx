"use client";

import { useState } from "react";
import { Check, Layers, Pencil, Plus, Trash2 } from "lucide-react";
import { Controller } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Field } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { EmptyState } from "@/components/ui/misc";
import { ConfirmDialog, type ConfirmState } from "@/components/ui/confirm-dialog";
import { formatCents, formatCentsPlain } from "@/lib/money";
import { planSchema, type PlanInput } from "@/lib/validation/admin";
import { deletePlanAction, savePlanAction } from "@/server/actions/admin";
import type { Plan } from "@/types/database";
import { RowMenu } from "../shared/row-menu";
import { useActionForm } from "../shared/use-action-form";

const lim = (v: number | null) => (v === null ? "" : String(v));
const show = (v: number | null) => (v === null ? "Ilimitado" : String(v));

function PlanForm({ initial, onDone }: { initial?: Plan; onDone: () => void }) {
  const { form, submit, pending, errors } = useActionForm<PlanInput>({
    schema: planSchema,
    defaultValues: {
      id: initial?.id ?? "",
      slug: initial?.slug ?? "",
      name: initial?.name ?? "",
      description: initial?.description ?? "",
      price: initial ? formatCentsPlain(Number(initial.price_cents)) : "0,00",
      billing_interval: initial?.billing_interval ?? "monthly",
      max_bank_accounts: lim(initial?.max_bank_accounts ?? null),
      max_credit_cards: lim(initial?.max_credit_cards ?? null),
      max_transactions_per_month: lim(initial?.max_transactions_per_month ?? null),
      max_goals: lim(initial?.max_goals ?? null),
      features: (initial?.features ?? []).join("\n"),
      is_active: initial?.is_active ?? true,
      sort_order: String(initial?.sort_order ?? 0) as unknown as number,
    },
    action: savePlanAction,
    onSuccess: onDone,
  });
  const limitField = (name: "max_bank_accounts" | "max_credit_cards" | "max_transactions_per_month" | "max_goals", label: string) => (
    <Field label={label} htmlFor={`pl-${name}`} error={errors[name]?.message}>
      <Input id={`pl-${name}`} inputMode="numeric" placeholder="Ilimitado" {...form.register(name)} />
    </Field>
  );
  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Nome" htmlFor="pl-name" error={errors.name?.message}><Input id="pl-name" {...form.register("name")} /></Field>
        <Field label="Identificador" htmlFor="pl-slug" error={errors.slug?.message} hint="Ex.: profissional"><Input id="pl-slug" {...form.register("slug")} disabled={!!initial?.is_default} /></Field>
      </div>
      <Field label="Descrição" htmlFor="pl-desc" error={errors.description?.message}><Input id="pl-desc" {...form.register("description")} /></Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Preço" htmlFor="pl-price" error={errors.price?.message}>
          <Controller control={form.control} name="price" render={({ field }) => <MoneyInput id="pl-price" value={String(field.value ?? "")} onChange={field.onChange} onBlur={field.onBlur} />} />
        </Field>
        <Field label="Cobrança" htmlFor="pl-int">
          <Select id="pl-int" {...form.register("billing_interval")}><option value="monthly">Mensal</option><option value="yearly">Anual</option></Select>
        </Field>
      </div>
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Limites <span className="font-normal text-muted">(vazio = ilimitado)</span></legend>
        <div className="grid grid-cols-2 gap-4">
          {limitField("max_bank_accounts", "Contas bancárias")}
          {limitField("max_credit_cards", "Cartões")}
          {limitField("max_transactions_per_month", "Lançamentos/mês")}
          {limitField("max_goals", "Metas")}
        </div>
      </fieldset>
      <Field label="Recursos exibidos (um por linha)" htmlFor="pl-feat"><Textarea id="pl-feat" rows={3} {...form.register("features")} /></Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Ordem de exibição" htmlFor="pl-order" error={errors.sort_order?.message}><Input id="pl-order" inputMode="numeric" {...form.register("sort_order")} /></Field>
        <label className="flex items-center gap-2 self-end pb-2 text-sm">
          <input type="checkbox" className="h-4 w-4 accent-[var(--primary)]" {...form.register("is_active")} /> Disponível para novos clientes
        </label>
      </div>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" onClick={onDone}>Cancelar</Button>
        <Button type="submit" loading={pending}>{initial ? "Salvar plano" : "Criar plano"}</Button>
      </div>
    </form>
  );
}

export function PlansView({ plans, counts, defaultPlanId }: { plans: Plan[]; counts: Record<string, number>; defaultPlanId: string | null }) {
  const [dialog, setDialog] = useState<{ value?: Plan } | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState>(null);
  return (
    <>
      <div className="mb-4 flex justify-end"><Button onClick={() => setDialog({})}><Plus className="h-4 w-4" /> Novo plano</Button></div>
      {plans.length === 0 ? (
        <Card><EmptyState icon={<Layers className="h-5 w-5" />} title="Nenhum plano" description="Crie planos com preços e limites." /></Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4" data-testid="plans-grid">
          {plans.map((p) => {
            const isDefault = defaultPlanId ? p.id === defaultPlanId : p.is_default;
            return (
              <Card key={p.id} className={`flex flex-col p-5 ${p.is_active ? "" : "opacity-70"}`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold">{p.name}</p>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {isDefault && <Badge tone="primary">Padrão</Badge>}
                      {!p.is_active && <Badge>Inativo</Badge>}
                    </div>
                  </div>
                  <RowMenu label={`Ações para ${p.name}`} items={[
                    { label: "Editar", icon: <Pencil className="h-4 w-4" />, onSelect: () => setDialog({ value: p }) },
                    { label: "Excluir", icon: <Trash2 className="h-4 w-4" />, danger: true, hidden: p.is_default, onSelect: () => setConfirm({
                      title: "Excluir plano?",
                      description: "Só é possível excluir planos sem assinaturas. Para retirar de venda, desative o plano.",
                      confirmLabel: "Excluir",
                      action: () => deletePlanAction(p.id),
                    }) },
                  ]} />
                </div>
                <p className="mt-3 text-2xl font-semibold tabular">
                  {Number(p.price_cents) === 0 ? "Grátis" : formatCents(Number(p.price_cents))}
                  {Number(p.price_cents) > 0 && <span className="text-sm font-normal text-muted">/{p.billing_interval === "yearly" ? "ano" : "mês"}</span>}
                </p>
                {p.description && <p className="mt-1 text-sm text-muted">{p.description}</p>}
                <dl className="mt-4 space-y-1.5 text-sm">
                  {[["Contas", p.max_bank_accounts], ["Cartões", p.max_credit_cards], ["Lançamentos/mês", p.max_transactions_per_month], ["Metas", p.max_goals]].map(([k, v]) => (
                    <div key={k as string} className="flex justify-between"><dt className="text-muted">{k}</dt><dd className="tabular">{show(v as number | null)}</dd></div>
                  ))}
                </dl>
                {p.features.length > 0 && (
                  <ul className="mt-4 space-y-1 text-sm">
                    {p.features.map((f) => <li key={f} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-success" />{f}</li>)}
                  </ul>
                )}
                <p className="mt-auto pt-4 text-xs text-muted">{counts[p.id] ?? 0} assinatura(s)</p>
              </Card>
            );
          })}
        </div>
      )}
      <Dialog open={!!dialog} onOpenChange={(o) => !o && setDialog(null)} title={dialog?.value ? "Editar plano" : "Novo plano"}>
        {dialog && <PlanForm initial={dialog.value} onDone={() => setDialog(null)} />}
      </Dialog>
      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}
