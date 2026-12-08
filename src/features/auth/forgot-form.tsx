"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useState, useTransition } from "react";
import Link from "next/link";
import { z } from "zod";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { forgotPasswordSchema } from "@/lib/validation/auth";
import { requestPasswordResetAction } from "@/server/actions/auth";

export function ForgotForm() {
  const [pending, start] = useTransition();
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const form = useForm<z.input<typeof forgotPasswordSchema>>({ resolver: zodResolver(forgotPasswordSchema), defaultValues: { email: "" } });

  if (done) {
    return (
      <div className="space-y-4 text-center">
        <CheckCircle2 className="mx-auto h-10 w-10 text-success" />
        <p className="text-sm text-muted" role="status">{done}</p>
        <Link href="/login" className="text-sm font-medium text-primary hover:underline">Voltar ao login</Link>
      </div>
    );
  }

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={form.handleSubmit((v) =>
        start(async () => {
          setError(null);
          const res = await requestPasswordResetAction(v);
          if (res.ok) setDone(res.message ?? "Enviado");
          else setError(res.error);
        }),
      )}
    >
      {error && <div role="alert" className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">{error}</div>}
      <Field label="E-mail" htmlFor="email" error={form.formState.errors.email?.message}>
        <Input id="email" type="email" autoComplete="email" autoFocus {...form.register("email")} />
      </Field>
      <Button type="submit" className="w-full" size="lg" loading={pending}>Enviar link de redefinição</Button>
      <p className="text-center text-sm">
        <Link href="/login" className="text-muted hover:text-foreground">Voltar ao login</Link>
      </p>
    </form>
  );
}
