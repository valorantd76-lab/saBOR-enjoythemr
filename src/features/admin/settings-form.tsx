"use client";

import { Controller } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { ColorPicker } from "@/components/ui/color-picker";
import { settingsSchema, type SettingsInput } from "@/lib/validation/admin";
import { updateSettingsAction } from "@/server/actions/admin";
import type { PlatformSettings } from "@/types/database";
import { useActionForm } from "../shared/use-action-form";
import type { PlanOption } from "./client-forms";

export function SettingsForm({ settings, plans }: { settings: PlatformSettings; plans: PlanOption[] }) {
  const { form, submit, pending, errors } = useActionForm<SettingsInput>({
    schema: settingsSchema,
    defaultValues: {
      platform_name: settings.platform_name,
      logo_url: settings.logo_url ?? "",
      primary_color: settings.primary_color,
      support_email: settings.support_email ?? "",
      support_phone: settings.support_phone ?? "",
      website_url: settings.website_url ?? "",
      address: settings.address ?? "",
      default_plan_id: settings.default_plan_id ?? "",
      max_support_access_hours: String(settings.max_support_access_hours) as unknown as number,
    },
    action: updateSettingsAction,
  });
  return (
    <form onSubmit={submit} className="space-y-6" noValidate>
      <section className="space-y-4">
        <h2 className="text-sm font-semibold">Marca</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Nome da plataforma" htmlFor="st-name" error={errors.platform_name?.message}><Input id="st-name" {...form.register("platform_name")} /></Field>
          <Field label="URL do logotipo" htmlFor="st-logo" error={errors.logo_url?.message} hint="Imagem quadrada via https://"><Input id="st-logo" placeholder="https://…" {...form.register("logo_url")} /></Field>
        </div>
        <Field label="Cor principal" htmlFor="st-color" error={errors.primary_color?.message}>
          <Controller control={form.control} name="primary_color" render={({ field }) => <ColorPicker id="st-color" value={field.value} onChange={field.onChange} />} />
        </Field>
      </section>
      <section className="space-y-4">
        <h2 className="text-sm font-semibold">Contato e suporte</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="E-mail de suporte" htmlFor="st-email" error={errors.support_email?.message}><Input id="st-email" type="email" {...form.register("support_email")} /></Field>
          <Field label="Telefone de suporte" htmlFor="st-phone" error={errors.support_phone?.message}><Input id="st-phone" type="tel" {...form.register("support_phone")} /></Field>
        </div>
        <Field label="Site" htmlFor="st-site" error={errors.website_url?.message}><Input id="st-site" placeholder="https://…" {...form.register("website_url")} /></Field>
        <Field label="Endereço" htmlFor="st-addr" error={errors.address?.message}><Textarea id="st-addr" rows={2} {...form.register("address")} /></Field>
      </section>
      <section className="space-y-4">
        <h2 className="text-sm font-semibold">Regras da plataforma</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Plano padrão para novos clientes" htmlFor="st-plan" error={errors.default_plan_id?.message}>
            <Select id="st-plan" {...form.register("default_plan_id")}>
              <option value="">Plano marcado como padrão do sistema</option>
              {plans.filter((p) => p.is_active).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
          </Field>
          <Field label="Duração máxima do acesso de suporte (horas)" htmlFor="st-hours" error={errors.max_support_access_hours?.message} hint="Entre 1 e 168 horas">
            <Input id="st-hours" inputMode="numeric" {...form.register("max_support_access_hours")} />
          </Field>
        </div>
        <p className="text-xs text-muted">Limites de uso (contas, cartões, lançamentos e metas) são definidos por plano, na página Planos.</p>
      </section>
      <div className="flex justify-end"><Button type="submit" loading={pending}>Salvar configurações</Button></div>
    </form>
  );
}
