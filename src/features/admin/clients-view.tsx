"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDownUp, Eye, KeyRound, Pencil, Plus, Search, Trash2, UserCheck, UserX, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Input, Select } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/misc";
import { Table, THead, Th, Tr, Td } from "@/components/ui/table";
import { ConfirmDialog, type ConfirmState } from "@/components/ui/confirm-dialog";
import { formatDate, formatDateTime } from "@/lib/dates";
import { SUBSCRIPTION_STATUS_LABELS } from "@/lib/labels";
import { deleteClientAction, setClientStatusAction } from "@/server/actions/admin";
import type { ClientFilters, ClientRow } from "@/server/queries/admin";
import { RowMenu } from "../shared/row-menu";
import { Pagination } from "../shared/pagination";
import { useUrlState } from "../shared/url-state";
import { CreateClientForm, EditClientForm, ResetPasswordPanel, SuspendForm, TempPasswordDialog, type PlanOption } from "./client-forms";

type DialogState =
  | { kind: "create" }
  | { kind: "edit"; client: ClientRow }
  | { kind: "reset"; client: ClientRow }
  | { kind: "suspend"; client: ClientRow }
  | null;

export function subscriptionBadge(sub: ClientRow["subscriptions"], today: string) {
  if (!sub) return <Badge>Sem plano</Badge>;
  const expired = sub.current_period_end && sub.current_period_end < today && (sub.status === "active" || sub.status === "past_due");
  if (expired) return <Badge tone="warning">Vencida</Badge>;
  const tone = sub.status === "active" ? "success" : sub.status === "past_due" ? "warning" : sub.status === "suspended" ? "danger" : "neutral";
  return <Badge tone={tone}>{SUBSCRIPTION_STATUS_LABELS[sub.status]}</Badge>;
}

/** Ações por cliente reutilizadas na lista e na página de detalhes. */
export function useClientActions() {
  const router = useRouter();
  const [dialog, setDialog] = useState<DialogState>(null);
  const [confirm, setConfirm] = useState<ConfirmState>(null);
  const [temp, setTemp] = useState<{ pwd: string; email?: string } | null>(null);
  const close = () => setDialog(null);
  const items = (c: ClientRow, opts: { showView?: boolean } = {}) => [
    { label: "Ver detalhes", icon: <Eye className="h-4 w-4" />, onSelect: () => router.push(`/admin/clientes/${c.id}`), hidden: !opts.showView },
    { label: "Editar cadastro", icon: <Pencil className="h-4 w-4" />, onSelect: () => setDialog({ kind: "edit", client: c }) },
    { label: "Redefinir senha", icon: <KeyRound className="h-4 w-4" />, onSelect: () => setDialog({ kind: "reset", client: c }) },
    c.status === "active"
      ? { label: "Suspender", icon: <UserX className="h-4 w-4" />, onSelect: () => setDialog({ kind: "suspend", client: c }) }
      : {
          label: "Reativar",
          icon: <UserCheck className="h-4 w-4" />,
          onSelect: () => setConfirm({
            title: "Reativar cliente?",
            description: `${c.email} voltará a acessar a plataforma normalmente.`,
            confirmLabel: "Reativar",
            danger: false,
            action: () => setClientStatusAction({ id: c.id, suspend: false }),
          }),
        },
    {
      label: "Excluir",
      icon: <Trash2 className="h-4 w-4" />,
      danger: true,
      onSelect: () => setConfirm({
        title: "Excluir cliente definitivamente?",
        description: "A conta, todos os dados financeiros e anexos do cliente serão apagados de forma permanente. Para apenas bloquear o acesso, use “Suspender”.",
        confirmLabel: "Excluir definitivamente",
        requireText: c.email,
        action: async () => {
          const res = await deleteClientAction({ id: c.id, confirm: c.email });
          if (res.ok && window.location.pathname !== "/admin/clientes") router.replace("/admin/clientes");
          return res;
        },
      }),
    },
  ];
  const dialogs = (plans: PlanOption[], defaultPlanId: string | null) => (
    <>
      <Dialog open={dialog?.kind === "create"} onOpenChange={(o) => !o && close()} title="Novo cliente" description="A conta é criada no servidor de autenticação; nenhuma senha é armazenada pela aplicação.">
        <CreateClientForm plans={plans} defaultPlanId={defaultPlanId} onDone={(r) => { close(); if (r.tempPassword) setTemp({ pwd: r.tempPassword, email: r.email }); }} />
      </Dialog>
      <Dialog open={dialog?.kind === "edit"} onOpenChange={(o) => !o && close()} title="Editar cadastro" size="sm">
        {dialog?.kind === "edit" && <EditClientForm client={dialog.client} onDone={close} />}
      </Dialog>
      <Dialog open={dialog?.kind === "reset"} onOpenChange={(o) => !o && close()} title="Redefinir senha" size="sm">
        {dialog?.kind === "reset" && <ResetPasswordPanel client={dialog.client} onDone={close} onTemp={(pwd) => setTemp({ pwd, email: dialog.client.email })} />}
      </Dialog>
      <Dialog open={dialog?.kind === "suspend"} onOpenChange={(o) => !o && close()} title="Suspender cliente" size="sm">
        {dialog?.kind === "suspend" && <SuspendForm client={dialog.client} onDone={close} />}
      </Dialog>
      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
      <TempPasswordDialog value={temp?.pwd ?? null} email={temp?.email} onClose={() => setTemp(null)} />
    </>
  );
  return { items, dialogs, openCreate: () => setDialog({ kind: "create" }) };
}

export function ClientsView({ rows, total, filters, plans, defaultPlanId, today }: {
  rows: ClientRow[];
  total: number;
  filters: ClientFilters;
  plans: PlanOption[];
  defaultPlanId: string | null;
  today: string;
}) {
  const { set, params } = useUrlState();
  const [q, setQ] = useState(filters.q ?? "");
  const actions = useClientActions();
  const sortBy = (col: ClientFilters["sort"]) => set({ ordem: col, dir: filters.sort === col && filters.dir === "desc" ? "asc" : "desc" });
  const sortTh = (col: ClientFilters["sort"], label: string, className?: string) => (
    <Th className={className}>
      <button className="inline-flex items-center gap-1 uppercase hover:text-foreground" onClick={() => sortBy(col)} aria-label={`Ordenar por ${label}`}>
        {label}
        <ArrowDownUp className={`h-3 w-3 ${filters.sort === col ? "text-primary" : "opacity-40"}`} />
      </button>
    </Th>
  );
  const hasFilters = !!(filters.q || filters.status || filters.plan || filters.sub);

  return (
    <>
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center">
        <form className="relative flex-1" onSubmit={(e) => { e.preventDefault(); set({ q }); }} role="search">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} onBlur={() => q !== (filters.q ?? "") && set({ q })} placeholder="Buscar por nome ou e-mail" className="pl-9" aria-label="Buscar clientes" />
        </form>
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <Select aria-label="Status" value={params.get("status") ?? ""} onChange={(e) => set({ status: e.target.value })} className="sm:w-36">
            <option value="">Todos status</option>
            <option value="active">Ativos</option>
            <option value="suspended">Suspensos</option>
          </Select>
          <Select aria-label="Plano" value={params.get("plano") ?? ""} onChange={(e) => set({ plano: e.target.value })} className="sm:w-40">
            <option value="">Todos planos</option>
            {plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
          <Select aria-label="Assinatura" value={params.get("assinatura") ?? ""} onChange={(e) => set({ assinatura: e.target.value })} className="col-span-2 sm:w-44">
            <option value="">Todas assinaturas</option>
            <option value="active">Ativas</option>
            <option value="expired">Vencidas</option>
            <option value="past_due">Em atraso</option>
            <option value="suspended">Suspensas</option>
            <option value="cancelled">Canceladas</option>
          </Select>
        </div>
        <Button onClick={actions.openCreate} className="shrink-0"><Plus className="h-4 w-4" /> Novo cliente</Button>
      </div>

      <Card>
        {rows.length === 0 ? (
          <EmptyState
            icon={<Users className="h-5 w-5" />}
            title={hasFilters ? "Nenhum cliente encontrado" : "Nenhum cliente cadastrado"}
            description={hasFilters ? "Ajuste a busca ou os filtros." : "Crie o primeiro cliente por convite ou senha temporária."}
            action={hasFilters ? <Button variant="outline" onClick={() => { setQ(""); set({ q: null, status: null, plano: null, assinatura: null }); }}>Limpar filtros</Button> : <Button onClick={actions.openCreate}><Plus className="h-4 w-4" />Novo cliente</Button>}
          />
        ) : (
          <>
            <Table data-testid="clients-table">
              <THead>
                <tr>
                  {sortTh("full_name", "Cliente")}
                  <Th>Status</Th>
                  <Th>Plano</Th>
                  {sortTh("created_at", "Cadastro")}
                  {sortTh("last_sign_in_at", "Último acesso")}
                  <Th className="w-10"><span className="sr-only">Ações</span></Th>
                </tr>
              </THead>
              <tbody>
                {rows.map((c) => (
                  <Tr key={c.id}>
                    <Td label="Cliente">
                      <Link href={`/admin/clientes/${c.id}`} className="block min-w-0 hover:underline">
                        <span className="block truncate font-medium">{c.full_name}</span>
                        <span className="block truncate text-xs text-muted">{c.email}</span>
                      </Link>
                    </Td>
                    <Td label="Status">
                      <div className="flex flex-wrap gap-1">
                        <Badge tone={c.status === "active" ? "success" : "danger"}>{c.status === "active" ? "Ativo" : "Suspenso"}</Badge>
                        {c.must_change_password && <Badge tone="info">Troca de senha pendente</Badge>}
                        {!c.last_sign_in_at && <Badge>Nunca acessou</Badge>}
                      </div>
                    </Td>
                    <Td label="Plano">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span>{c.subscriptions?.plans?.name ?? "—"}</span>
                        {subscriptionBadge(c.subscriptions, today)}
                      </div>
                      {c.subscriptions?.current_period_end && <span className="block text-xs text-muted">vence {formatDate(c.subscriptions.current_period_end)}</span>}
                    </Td>
                    <Td label="Cadastro" className="tabular">{formatDate(c.created_at.slice(0, 10))}</Td>
                    <Td label="Último acesso" className="tabular">{c.last_sign_in_at ? formatDateTime(c.last_sign_in_at) : "—"}</Td>
                    <Td className="text-right">
                      <RowMenu label={`Ações para ${c.email}`} items={actions.items(c, { showView: true })} />
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
            <Pagination page={filters.page} pageSize={filters.pageSize} total={total} />
          </>
        )}
      </Card>
      {actions.dialogs(plans, defaultPlanId)}
    </>
  );
}
