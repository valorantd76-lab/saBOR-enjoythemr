"use client";

import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { profileSchema, TIMEZONES, type ProfileInput } from "@/lib/validation/auth";
import { updateProfileAction } from "@/server/actions/profile";
import { useActionForm } from "../shared/use-action-form";

export function ProfileForm({ initial, email }: { initial: { full_name: string; phone: string | null; timezone: string }; email: string }) {
  const { form, submit, pending, errors } = useActionForm<ProfileInput>({
    schema: profileSchema,
    defaultValues: { full_name: initial.full_name, phone: initial.phone ?? "", timezone: initial.timezone },
    action: updateProfileAction,
  });
  const known = TIMEZONES.some((t) => t.value === initial.timezone);
  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Field label="E-mail" htmlFor="pf-email" hint="Para alterar o e-mail de acesso, fale com o suporte.">
        <Input id="pf-email" value={email} disabled readOnly />
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Nome completo" htmlFor="pf-name" error={errors.full_name?.message}>
          <Input id="pf-name" autoComplete="name" {...form.register("full_name")} />
        </Field>
        <Field label="Telefone" htmlFor="pf-phone" error={errors.phone?.message}>
          <Input id="pf-phone" type="tel" autoComplete="tel" placeholder="(00) 00000-0000" {...form.register("phone")} />
        </Field>
      </div>
      <Field label="Fuso horário" htmlFor="pf-tz" error={errors.timezone?.message} hint="Define o que é “hoje” para saldos, vencimentos e relatórios.">
        <Select id="pf-tz" {...form.register("timezone")}>
          {!known && <option value={initial.timezone}>{initial.timezone}</option>}
          {TIMEZONES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
        </Select>
      </Field>
      <div className="flex justify-end">
        <Button type="submit" loading={pending}>Salvar perfil</Button>
      </div>
    </form>
  );
}
