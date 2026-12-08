"use client";

import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { SUBSCRIPTION_STATUS_LABELS } from "@/lib/labels";
import { subscriptionSchema, type SubscriptionInput } from "@/lib/validation/admin";
import { updateSubscriptionAction } from "@/server/actions/admin";
import { useActionForm } from "../shared/use-action-form";
import type { PlanOption } from "./client-forms";

export function SubscriptionForm({ userId, plans, current }: {
  userId: string;
  plans: PlanOption[];
  current: { plan_id: string; status: string; current_period_end: string | null; notes: string | null } | null;
}) {
  const { form, submit, pending, errors } = useActionForm<SubscriptionInput>({
    schema: subscriptionSchema,
    defaultValues: {
      user_id: userId,
      plan_id: current?.plan_id ?? plans.find((p) => p.is_active)?.id ?? "",
      status: (current?.status as SubscriptionInput["status"]) ?? "active",
      current_period_end: current?.current_period_end ?? "",
      notes: current?.notes ?? "",
    },
    action: updateSubscriptionAction,
  });
  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Plano" htmlFor="sub-plan" error={errors.plan_id?.message}>
          <Select id="sub-plan" {...form.register("plan_id")}>
            {plans.map((p) => <option key={p.id} value={p.id}>{p.name}{p.is_active ? "" : " (inativo)"}</option>)}
          </Select>
        </Field>
        <Field label="Status" htmlFor="sub-status" error={errors.status?.message}>
          <Select id="sub-status" {...form.register("status")}>
            {Object.entries(SUBSCRIPTION_STATUS_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </Select>
        </Field>
      </div>
      <Field label="Vencimento do período" htmlFor="sub-end" error={errors.current_period_end?.message} hint="Deixe vazio para assinatura sem vencimento.">
        <Input id="sub-end" type="date" {...form.register("current_period_end")} />
      </Field>
      <Field label="Observações internas" htmlFor="sub-notes" error={errors.notes?.message}>
        <Textarea id="sub-notes" rows={2} {...form.register("notes")} />
      </Field>
      <p className="text-xs text-muted">
        “Suspensa” bloqueia o acesso do cliente aos dados até a reativação. Cobranças automáticas dependem da futura integração com gateway de pagamento;
        nenhum pagamento é registrado aqui.
      </p>
      <div className="flex justify-end"><Button type="submit" loading={pending}>Salvar assinatura</Button></div>
    </form>
  );
}
