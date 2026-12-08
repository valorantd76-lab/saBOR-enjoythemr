"use client";

import { useForm, type DefaultValues, type FieldValues, type Path, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTransition } from "react";
import { toast } from "sonner";
import type { z } from "zod";
import type { ActionResult } from "@/lib/action-result";

/**
 * Liga react-hook-form + Zod a uma Server Action: valida no cliente, envia,
 * aplica erros de campo vindos do servidor e mostra notificações.
 */
export function useActionForm<TValues extends FieldValues, R = unknown>(opts: {
  schema: z.ZodType;
  defaultValues: DefaultValues<TValues>;
  action: (values: TValues) => Promise<ActionResult<R>>;
  onSuccess?: (res: Extract<ActionResult<R>, { ok: true }>) => void;
}) {
  const [pending, start] = useTransition();
  const form = useForm<TValues>({
    // valida com o mesmo schema do servidor; raw: envia os valores digitados (o servidor converte)
    resolver: zodResolver(opts.schema as never, undefined, { raw: true }) as unknown as Resolver<TValues>,
    defaultValues: opts.defaultValues,
  });

  const submit = form.handleSubmit((values) =>
    start(async () => {
      const res = await opts.action(values);
      if (res.ok) {
        toast.success(res.message ?? "Salvo");
        opts.onSuccess?.(res);
      } else {
        if (res.fieldErrors) {
          for (const [k, msg] of Object.entries(res.fieldErrors)) {
            form.setError(k as Path<TValues>, { message: msg });
          }
        }
        toast.error(res.error);
      }
    }),
  );

  return { form, submit, pending, errors: form.formState.errors };
}
