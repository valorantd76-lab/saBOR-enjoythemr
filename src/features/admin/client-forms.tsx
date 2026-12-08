"use client";

import { useState, useTransition } from "react";
import { Copy, KeyRound, Mail } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { createClientSchema, updateClientSchema, type CreateClientInput, type UpdateClientInput } from "@/lib/validation/admin";
import { createClientAction, resetClientPasswordAction, setClientStatusAction, updateClientAction } from "@/server/actions/admin";
import { useActionForm } from "../shared/use-action-form";
import { Segmented } from "../shared/segmented";

export interface PlanOption { id: string; name: string; is_active: boolean }

/** Mostra a senha temporária uma única vez (ela não é armazenada em lugar nenhum). */
export function TempPasswordDialog({ value, email, onClose }: { value: string | null; email?: string; onClose: () => void }) {
  return (
    <Dialog open={!!value} onOpenChange={(o) => !o && onClose()} title="Senha temporária gerada" size="sm">
      <div className="space-y-4">
        <p className="text-sm text-muted">
          Envie esta senha ao cliente{email ? ` (${email})` : ""} por um canal seguro. Ela <strong className="text-foreground">não será exibida novamente</strong> e
          o cliente deverá trocá-la no primeiro acesso.
        </p>
        <div className="flex items-center gap-2">
          <Input readOnly value={value ?? ""} className="font-mono" aria-label="Senha temporária" data-testid="temp-password" onFocus={(e) => e.currentTarget.select()} />
          <Button
            variant="outline"
            aria-label="Copiar senha"
            onClick={() => navigator.clipboard.writeText(value ?? "").then(() => toast.success("Senha copiada"), () => toast.error("Não foi possível copiar"))}
          >
            <Copy className="h-4 w-4" />
          </Button>
        </div>
        <div className="flex justify-end"><Button onClick={onClose}>Concluir</Button></div>
      </div>
    </Dialog>
  );
}

export function CreateClientForm({ plans, defaultPlanId, onDone }: { plans: PlanOption[]; defaultPlanId: string | null; onDone: (res: { tempPassword?: string; email: string }) => void }) {
  const { form, submit, pending, errors } = useActionForm<CreateClientInput, { id: string; tempPassword?: string }>({
    schema: createClientSchema,
    defaultValues: { full_name: "", email: "", plan_id: defaultPlanId ?? "", method: "invite" },
    action: createClientAction,
    onSuccess: (res) => onDone({ tempPassword: res.data?.tempPassword, email: form.getValues("email") }),
  });
  const method = form.watch("method");
  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Field label="Nome completo" htmlFor="cc-name" error={errors.full_name?.message}>
        <Input id="cc-name" autoComplete="off" {...form.register("full_name")} />
      </Field>
      <Field label="E-mail" htmlFor="cc-email" error={errors.email?.message}>
        <Input id="cc-email" type="email" autoComplete="off" {...form.register("email")} />
      </Field>
      <Field label="Plano" htmlFor="cc-plan" error={errors.plan_id?.message}>
        <Select id="cc-plan" {...form.register("plan_id")}>
          <option value="">Plano padrão da plataforma</option>
          {plans.filter((p) => p.is_active).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </Select>
      </Field>
      <Field label="Forma de acesso">
        <Segmented
          value={method}
          onChange={(v) => form.setValue("method", v)}
          options={[{ value: "invite", label: "Convite por e-mail" }, { value: "temp_password", label: "Senha temporária" }]}
        />
      </Field>
      <p className="text-xs text-muted">
        {method === "invite"
          ? "O cliente recebe um link seguro para definir a própria senha."
          : "Uma senha forte e aleatória será gerada e exibida uma única vez. O cliente deverá trocá-la no primeiro login."}
      </p>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="submit" loading={pending}>{method === "invite" ? "Enviar convite" : "Criar cliente"}</Button>
      </div>
    </form>
  );
}

export function EditClientForm({ client, onDone }: { client: { id: string; full_name: string; phone: string | null }; onDone: () => void }) {
  const { form, submit, pending, errors } = useActionForm<UpdateClientInput>({
    schema: updateClientSchema,
    defaultValues: { id: client.id, full_name: client.full_name, phone: client.phone ?? "" },
    action: updateClientAction,
    onSuccess: onDone,
  });
  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Field label="Nome completo" htmlFor="ec-name" error={errors.full_name?.message}>
        <Input id="ec-name" {...form.register("full_name")} />
      </Field>
      <Field label="Telefone" htmlFor="ec-phone" error={errors.phone?.message}>
        <Input id="ec-phone" type="tel" {...form.register("phone")} />
      </Field>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" onClick={onDone}>Cancelar</Button>
        <Button type="submit" loading={pending}>Salvar</Button>
      </div>
    </form>
  );
}

export function ResetPasswordPanel({ client, onTemp, onDone }: { client: { id: string; email: string }; onTemp: (pwd: string) => void; onDone: () => void }) {
  const [pending, start] = useTransition();
  const run = (mode: "email" | "temp") =>
    start(async () => {
      const res = await resetClientPasswordAction({ id: client.id, mode });
      if (!res.ok) return void toast.error(res.error);
      toast.success(res.message ?? "Concluído");
      const pwd = (res.data as { tempPassword?: string } | undefined)?.tempPassword;
      onDone();
      if (pwd) onTemp(pwd);
    });
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">Escolha como o cliente <strong className="text-foreground">{client.email}</strong> vai redefinir a senha.</p>
      <button type="button" disabled={pending} onClick={() => run("email")} className="flex w-full items-start gap-3 rounded-lg border border-border p-3 text-left hover:bg-surface-2 disabled:opacity-60">
        <Mail className="mt-0.5 h-4 w-4 text-primary" />
        <span><span className="block text-sm font-medium">Enviar link por e-mail</span><span className="text-xs text-muted">Recomendado. O cliente define a nova senha pelo link.</span></span>
      </button>
      <button type="button" disabled={pending} onClick={() => run("temp")} className="flex w-full items-start gap-3 rounded-lg border border-border p-3 text-left hover:bg-surface-2 disabled:opacity-60">
        <KeyRound className="mt-0.5 h-4 w-4 text-primary" />
        <span><span className="block text-sm font-medium">Gerar senha temporária</span><span className="text-xs text-muted">A senha atual deixa de funcionar e a troca é exigida no próximo login.</span></span>
      </button>
    </div>
  );
}

export function SuspendForm({ client, onDone }: { client: { id: string; email: string }; onDone: () => void }) {
  const [reason, setReason] = useState("");
  const [pending, start] = useTransition();
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        <strong className="text-foreground">{client.email}</strong> não conseguirá entrar nem acessar os dados enquanto estiver suspenso. Os dados são mantidos.
      </p>
      <Field label="Motivo (opcional, visível ao cliente)" htmlFor="sus-reason">
        <Textarea id="sus-reason" rows={2} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" onClick={onDone}>Cancelar</Button>
        <Button
          variant="danger"
          loading={pending}
          onClick={() => start(async () => {
            const res = await setClientStatusAction({ id: client.id, suspend: true, reason });
            if (res.ok) { toast.success(res.message ?? "Cliente suspenso"); onDone(); } else toast.error(res.error);
          })}
        >
          Suspender
        </Button>
      </div>
    </div>
  );
}
