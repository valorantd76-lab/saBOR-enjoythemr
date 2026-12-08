"use client";

import { useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "./button";
import { Dialog } from "./dialog";
import { Input } from "./input";
import type { ActionResult } from "@/lib/action-result";

/** Botão que pede confirmação antes de executar uma ação destrutiva. */
export function ConfirmAction({
  trigger,
  title,
  description,
  confirmLabel = "Confirmar",
  danger = true,
  requireText,
  action,
  onDone,
}: {
  trigger: (open: () => void) => ReactNode;
  title: string;
  description: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
  /** exige digitar este texto para confirmar */
  requireText?: string;
  action: () => Promise<ActionResult<unknown>>;
  onDone?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [pending, start] = useTransition();

  const run = () =>
    start(async () => {
      const res = await action();
      if (res.ok) {
        toast.success(res.message ?? "Concluído");
        setOpen(false);
        setTyped("");
        onDone?.();
      } else {
        toast.error(res.error);
      }
    });

  return (
    <>
      {trigger(() => setOpen(true))}
      <Dialog open={open} onOpenChange={setOpen} title={title} size="sm">
        <div className="space-y-4">
          <div className="text-sm text-muted">{description}</div>
          {requireText && (
            <div className="space-y-1.5">
              <p className="text-xs text-muted">
                Digite <strong className="text-foreground">{requireText}</strong> para confirmar:
              </p>
              <Input value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Confirmação" />
            </div>
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button
              variant={danger ? "danger" : "primary"}
              loading={pending}
              disabled={requireText ? typed.trim() !== requireText : false}
              onClick={run}
            >
              {confirmLabel}
            </Button>
          </div>
        </div>
      </Dialog>
    </>
  );
}

/** Versão controlada: abre a partir de qualquer evento (ex.: item de menu). */
export function ConfirmDialog({
  state,
  onClose,
}: {
  state: { title: string; description: ReactNode; confirmLabel?: string; danger?: boolean; requireText?: string; action: () => Promise<ActionResult<unknown>> } | null;
  onClose: () => void;
}) {
  const [typed, setTyped] = useState("");
  const [pending, start] = useTransition();
  const close = () => {
    setTyped("");
    onClose();
  };
  return (
    <Dialog open={!!state} onOpenChange={(o) => !o && close()} title={state?.title ?? ""} size="sm">
      {state && (
        <div className="space-y-4">
          <div className="text-sm text-muted">{state.description}</div>
          {state.requireText && (
            <div className="space-y-1.5">
              <p className="text-xs text-muted">
                Digite <strong className="text-foreground">{state.requireText}</strong> para confirmar:
              </p>
              <Input value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Confirmação" />
            </div>
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={close}>Cancelar</Button>
            <Button
              variant={state.danger === false ? "primary" : "danger"}
              loading={pending}
              disabled={state.requireText ? typed.trim() !== state.requireText : false}
              onClick={() =>
                start(async () => {
                  const res = await state.action();
                  if (res.ok) {
                    toast.success(res.message ?? "Concluído");
                    close();
                  } else toast.error(res.error);
                })
              }
            >
              {state.confirmLabel ?? "Confirmar"}
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}

export type ConfirmState = Parameters<typeof ConfirmDialog>[0]["state"];
