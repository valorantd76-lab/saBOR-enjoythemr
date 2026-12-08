"use client";

import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { changePasswordSchema, type ChangePasswordInput } from "@/lib/validation/auth";
import { changePasswordAction } from "@/server/actions/auth";
import { useActionForm } from "../shared/use-action-form";

export function ChangePasswordForm() {
  const { form, submit, pending, errors } = useActionForm<ChangePasswordInput>({
    schema: changePasswordSchema,
    defaultValues: { current: "", password: "", confirm: "" },
    action: changePasswordAction,
    onSuccess: () => form.reset(),
  });
  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Field label="Senha atual" htmlFor="cp-current" error={errors.current?.message}>
        <Input id="cp-current" type="password" autoComplete="current-password" {...form.register("current")} />
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Nova senha" htmlFor="cp-new" error={errors.password?.message} hint="Mínimo de 8 caracteres, com maiúsculas, minúsculas e números.">
          <Input id="cp-new" type="password" autoComplete="new-password" {...form.register("password")} />
        </Field>
        <Field label="Confirmar nova senha" htmlFor="cp-confirm" error={errors.confirm?.message}>
          <Input id="cp-confirm" type="password" autoComplete="new-password" {...form.register("confirm")} />
        </Field>
      </div>
      <div className="flex justify-end">
        <Button type="submit" loading={pending}>Alterar senha</Button>
      </div>
    </form>
  );
}
