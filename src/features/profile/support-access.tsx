"use client";

import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Select, Textarea } from "@/components/ui/input";
import { ConfirmAction } from "@/components/ui/confirm-dialog";
import { formatDateTime } from "@/lib/dates";
import { supportGrantSchema, type SupportGrantInput } from "@/lib/validation/auth";
import { createSupportGrantAction, revokeSupportGrantAction } from "@/server/actions/profile";
import { useActionForm } from "../shared/use-action-form";
import type { SupportGrant } from "@/types/database";

export function SupportAccess({ grants, maxHours, now }: { grants: SupportGrant[]; maxHours: number; now: string }) {
  const [showForm, setShowForm] = useState(false);
  const active = grants.find((g) => !g.revoked_at && Date.parse(g.expires_at) > Date.parse(now));
  const hourOptions = [1, 4, 12, 24, 48, 72, 168].filter((h) => h <= maxHours);
  if (!hourOptions.includes(maxHours)) hourOptions.push(maxHours);
  const { form, submit, pending, errors } = useActionForm<SupportGrantInput>({
    schema: supportGrantSchema,
    defaultValues: { reason: "", hours: String(Math.min(24, maxHours)) as unknown as number },
    action: createSupportGrantAction,
    onSuccess: () => {
      form.reset();
      setShowForm(false);
    },
  });

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        A equipe administrativa <strong className="text-foreground">não tem acesso</strong> aos seus dados financeiros. Se precisar de ajuda,
        você pode autorizar uma leitura temporária (somente visualização). Cada acesso fica registrado e você pode revogar a qualquer momento.
      </p>
      {active ? (
        <div className="flex flex-col gap-3 rounded-lg border border-warning/40 bg-warning/10 p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2 text-sm">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden />
            <div>
              <p className="font-medium">Acesso de suporte ativo até {formatDateTime(active.expires_at)}</p>
              <p className="text-xs text-muted">Motivo: {active.reason}</p>
            </div>
          </div>
          <ConfirmAction
            title="Revogar acesso de suporte?"
            description="O suporte deixará de visualizar seus dados imediatamente."
            confirmLabel="Revogar"
            action={() => revokeSupportGrantAction(active.id)}
            trigger={(open) => <Button variant="outline" size="sm" onClick={open}>Revogar agora</Button>}
          />
        </div>
      ) : showForm ? (
        <form onSubmit={submit} className="space-y-4 rounded-lg border border-border p-3" noValidate>
          <Field label="Motivo do atendimento" htmlFor="sg-reason" error={errors.reason?.message}>
            <Textarea id="sg-reason" rows={2} placeholder="Ex.: conferir saldo divergente na conta X" {...form.register("reason")} />
          </Field>
          <Field label="Duração" htmlFor="sg-hours" error={errors.hours?.message} hint={`Máximo permitido pela plataforma: ${maxHours} h`}>
            <Select id="sg-hours" {...form.register("hours")}>
              {hourOptions.map((h) => <option key={h} value={h}>{h < 24 ? `${h} hora${h > 1 ? "s" : ""}` : `${h / 24} dia${h > 24 ? "s" : ""}`}</option>)}
            </Select>
          </Field>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={() => setShowForm(false)}>Cancelar</Button>
            <Button type="submit" loading={pending}>Autorizar acesso</Button>
          </div>
        </form>
      ) : (
        <Button variant="outline" onClick={() => setShowForm(true)}>Autorizar acesso temporário</Button>
      )}
      {grants.length > 0 && (
        <div>
          <h3 className="mb-2 text-xs font-medium uppercase text-muted">Histórico de autorizações</h3>
          <ul className="divide-y divide-border text-sm">
            {grants.map((g) => {
              const status = g.revoked_at ? "Revogado" : Date.parse(g.expires_at) > Date.parse(now) ? "Ativo" : "Expirado";
              return (
                <li key={g.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <div className="min-w-0">
                    <p className="truncate">{g.reason}</p>
                    <p className="text-xs text-muted">Criado em {formatDateTime(g.created_at)} · {g.revoked_at ? `revogado em ${formatDateTime(g.revoked_at)}` : `expira em ${formatDateTime(g.expires_at)}`}</p>
                  </div>
                  <Badge tone={status === "Ativo" ? "warning" : "neutral"}>{status}</Badge>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
