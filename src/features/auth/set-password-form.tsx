"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { setPasswordSchema, type SetPasswordInput } from "@/lib/validation/auth";
import { establishSessionAction, setNewPasswordAction } from "@/server/actions/auth";

export function SetPasswordForm({ hasSession }: { hasSession: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [ready, setReady] = useState(hasSession);
  const [error, setError] = useState<string | null>(null);
  const form = useForm<SetPasswordInput>({ resolver: zodResolver(setPasswordSchema), defaultValues: { password: "", confirm: "" } });

  // Links no formato padrão do Supabase trazem os tokens no fragmento (#access_token=...)
  useEffect(() => {
    if (hasSession || typeof window === "undefined") return;
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const at = hash.get("access_token");
    const rt = hash.get("refresh_token");
    const fail = (msg: string | null) => queueMicrotask(() => setError(msg));
    if (hash.get("error_description")) {
      fail(hash.get("error_description"));
      return;
    }
    if (at && rt) {
      window.history.replaceState(null, "", window.location.pathname);
      establishSessionAction(at, rt).then((res) => {
        if (res.ok) setReady(true);
        else setError(res.error);
      });
    } else {
      fail("Link inválido ou expirado. Solicite um novo link de acesso.");
    }
  }, [hasSession]);

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={form.handleSubmit((v) =>
        start(async () => {
          setError(null);
          const res = await setNewPasswordAction(v);
          if (!res.ok) {
            setError(res.error);
            return;
          }
          toast.success(res.message);
          router.replace(res.data!.redirectTo);
          router.refresh();
        }),
      )}
    >
      {error && <div role="alert" className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">{error}</div>}
      <Field label="Nova senha" htmlFor="password" error={form.formState.errors.password?.message} hint="Mínimo 8 caracteres, com maiúsculas, minúsculas e números.">
        <Input id="password" type="password" autoComplete="new-password" {...form.register("password")} disabled={!ready} />
      </Field>
      <Field label="Confirmar senha" htmlFor="confirm" error={form.formState.errors.confirm?.message}>
        <Input id="confirm" type="password" autoComplete="new-password" {...form.register("confirm")} disabled={!ready} />
      </Field>
      <Button type="submit" className="w-full" size="lg" loading={pending} disabled={!ready}>Salvar senha</Button>
    </form>
  );
}
