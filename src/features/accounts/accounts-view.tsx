"use client";

import { useState } from "react";
import { Archive, ArchiveRestore, ArrowLeftRight, Landmark, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { EmptyState, Money } from "@/components/ui/misc";
import { Table, THead, Th, Tr, Td } from "@/components/ui/table";
import { ConfirmDialog, type ConfirmState } from "@/components/ui/confirm-dialog";
import { ACCOUNT_TYPE_LABELS } from "@/lib/labels";
import { formatDate } from "@/lib/dates";
import { deleteBankAccount, deleteTransfer, setBankAccountArchived } from "@/server/actions/finance";
import type { BankAccountWithBalance, Transfer } from "@/types/database";
import { AccountForm } from "./account-form";
import { TransferForm } from "./transfer-form";
import { RowMenu } from "../shared/row-menu";

export function AccountsView({ accounts, transfers, today }: { accounts: BankAccountWithBalance[]; transfers: Transfer[]; today: string }) {
  const [accountDialog, setAccountDialog] = useState<{ value?: BankAccountWithBalance } | null>(null);
  const [transferDialog, setTransferDialog] = useState<{ value?: Transfer } | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState>(null);
  const active = accounts.filter((a) => !a.is_archived);
  const name = (id: string) => accounts.find((a) => a.id === id)?.name ?? "—";
  const total = active.reduce((s, a) => s + a.current_balance_cents, 0);

  return (
    <>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm text-muted">Saldo consolidado</p>
          <Money cents={total} className="text-2xl font-semibold tracking-tight" tone="auto" />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setTransferDialog({})} disabled={active.length < 2}>
            <ArrowLeftRight className="h-4 w-4" /> Transferir
          </Button>
          <Button onClick={() => setAccountDialog({})}><Plus className="h-4 w-4" /> Nova conta</Button>
        </div>
      </div>

      {accounts.length === 0 ? (
        <Card><EmptyState icon={<Landmark className="h-5 w-5" />} title="Nenhuma conta cadastrada" description="Cadastre suas contas bancárias, carteiras e investimentos." action={<Button onClick={() => setAccountDialog({})}><Plus className="h-4 w-4" />Nova conta</Button>} /></Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3" data-testid="accounts-grid">
          {accounts.map((a) => (
            <Card key={a.id} className={`relative overflow-hidden ${a.is_archived ? "opacity-60" : ""}`}>
              <div className="absolute inset-y-0 left-0 w-1" style={{ background: a.color }} aria-hidden />
              <div className="flex items-start justify-between gap-2 p-4 pl-5">
                <div className="min-w-0">
                  <p className="truncate font-medium">{a.name}</p>
                  <p className="truncate text-xs text-muted">{[a.bank, ACCOUNT_TYPE_LABELS[a.type]].filter(Boolean).join(" · ")}</p>
                </div>
                <div className="flex items-center gap-1">
                  {a.is_archived && <Badge>Arquivada</Badge>}
                  <RowMenu label={`Ações para ${a.name}`} items={[
                    { label: "Editar", icon: <Pencil className="h-4 w-4" />, onSelect: () => setAccountDialog({ value: a }) },
                    { label: a.is_archived ? "Reativar" : "Arquivar", icon: a.is_archived ? <ArchiveRestore className="h-4 w-4" /> : <Archive className="h-4 w-4" />, onSelect: () => setConfirm({
                      title: a.is_archived ? "Reativar conta?" : "Arquivar conta?",
                      description: a.is_archived ? "A conta voltará a aparecer nos formulários." : "A conta deixa de aparecer nos formulários, mas o histórico e o saldo são preservados.",
                      danger: false, confirmLabel: a.is_archived ? "Reativar" : "Arquivar",
                      action: () => setBankAccountArchived(a.id, !a.is_archived),
                    }) },
                    { label: "Excluir", icon: <Trash2 className="h-4 w-4" />, danger: true, onSelect: () => setConfirm({
                      title: "Excluir conta?", description: `A conta "${a.name}" só pode ser excluída se não tiver movimentações.`, confirmLabel: "Excluir",
                      action: () => deleteBankAccount(a.id),
                    }) },
                  ]} />
                </div>
              </div>
              <div className="px-5 pb-4">
                <p className="text-xs text-muted">Saldo atual</p>
                <Money cents={a.current_balance_cents} className="text-xl font-semibold" tone="auto" />
                <div className="mt-3 grid grid-cols-2 gap-2 border-t border-border pt-3 text-xs">
                  <div><p className="text-muted">Saldo inicial</p><Money cents={a.initial_balance_cents} /></div>
                  <div><p className="text-muted">Previsto</p><Money cents={a.projected_balance_cents} /></div>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Card className="mt-6">
        <CardHeader title="Histórico de transferências" description="Movimentações entre suas contas" />
        {transfers.length === 0 ? (
          <EmptyState title="Nenhuma transferência registrada" className="py-8" />
        ) : (
          <Table className="mt-3">
            <THead><tr><Th>Data</Th><Th>Origem → Destino</Th><Th>Descrição</Th><Th className="text-right">Valor</Th><Th className="w-10"><span className="sr-only">Ações</span></Th></tr></THead>
            <tbody>
              {transfers.map((t) => (
                <Tr key={t.id}>
                  <Td label="Data" className="text-muted">{formatDate(t.date)}</Td>
                  <Td label="Contas">{name(t.from_account_id)} → {name(t.to_account_id)}</Td>
                  <Td label="Descrição" className="text-muted">{t.description ?? "—"}</Td>
                  <Td label="Valor" className="font-medium md:text-right"><Money cents={t.amount_cents} /></Td>
                  <Td className="justify-end">
                    <RowMenu items={[
                      { label: "Editar", icon: <Pencil className="h-4 w-4" />, onSelect: () => setTransferDialog({ value: t }) },
                      { label: "Excluir", icon: <Trash2 className="h-4 w-4" />, danger: true, onSelect: () => setConfirm({
                        title: "Excluir transferência?", description: "Os saldos das duas contas serão recalculados.", confirmLabel: "Excluir",
                        action: () => deleteTransfer(t.id),
                      }) },
                    ]} />
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <Dialog open={!!accountDialog} onOpenChange={(o) => !o && setAccountDialog(null)} title={accountDialog?.value ? "Editar conta" : "Nova conta bancária"}>
        {accountDialog && <AccountForm initial={accountDialog.value} onDone={() => setAccountDialog(null)} />}
      </Dialog>
      <Dialog open={!!transferDialog} onOpenChange={(o) => !o && setTransferDialog(null)} title={transferDialog?.value ? "Editar transferência" : "Transferência entre contas"}>
        {transferDialog && (
          <TransferForm
            accounts={(transferDialog.value ? accounts : active).map((a) => ({ id: a.id, name: a.name }))}
            today={today}
            initial={transferDialog.value}
            onDone={() => setTransferDialog(null)}
          />
        )}
      </Dialog>
      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}
