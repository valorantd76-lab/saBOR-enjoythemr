import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, Eye, ShieldOff } from "lucide-react";
import { PageHeader, Money, EmptyState } from "@/components/ui/misc";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, THead, Th, Tr, Td } from "@/components/ui/table";
import { requireSuperAdmin } from "@/server/auth/session";
import { createSupabaseServerClient } from "@/server/supabase/server";
import { getActiveSupportGrant, getClient } from "@/server/queries/admin";
import { audit } from "@/server/audit";
import { formatDate, formatDateTime } from "@/lib/dates";
import { BILL_STATUS_LABELS, TX_STATUS_LABELS } from "@/lib/labels";

export const metadata: Metadata = { title: "Visualização de suporte" };

/**
 * Visualização excepcional, somente leitura, dos dados de um cliente.
 * Só funciona com autorização ativa concedida pelo próprio cliente; o banco
 * (has_support_access) aplica a mesma regra e cada abertura é auditada.
 */
export default async function SupportViewPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSuperAdmin();
  const { id } = await params;
  const client = await getClient(id);
  if (!client) notFound();
  const grant = await getActiveSupportGrant(id);

  if (!grant) {
    return (
      <>
        <Link href={`/admin/clientes/${id}`} className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-foreground"><ChevronLeft className="h-4 w-4" /> Voltar</Link>
        <Card><EmptyState icon={<ShieldOff className="h-5 w-5" />} title="Sem autorização de suporte" description="Este cliente não concedeu acesso de suporte ou a autorização expirou/foi revogada." /></Card>
      </>
    );
  }

  await audit(session, "support.viewed", { type: "profile", id, label: client.email }, { grant_id: grant.id, reason: grant.reason });
  const supabase = await createSupabaseServerClient();
  const [accounts, txs, bills, cards] = await Promise.all([
    supabase.from("v_account_balances").select("id, name, bank, current_balance_cents, is_archived").eq("owner_id", id).order("name"),
    supabase.from("transactions").select("id, date, description, type, amount_cents, status, category:categories(name), account:bank_accounts(name), card:credit_cards(name)").eq("owner_id", id).order("date", { ascending: false }).limit(50),
    supabase.from("v_bills").select("id, description, kind, amount_cents, due_date, effective_status").eq("owner_id", id).in("status", ["pending"]).order("due_date").limit(30),
    supabase.from("v_credit_cards").select("id, name, limit_cents, used_cents, available_cents").eq("owner_id", id).order("name"),
  ]);
  type Named = { name: string } | null;

  return (
    <>
      <Link href={`/admin/clientes/${id}`} className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-foreground"><ChevronLeft className="h-4 w-4" /> {client.full_name}</Link>
      <PageHeader title="Visualização de suporte" description={`${client.full_name} · somente leitura`} />
      <div className="mb-4 flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
        <Eye className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden />
        <p>Acesso autorizado pelo cliente até <strong>{formatDateTime(grant.expires_at)}</strong>. Motivo: {grant.reason}. Esta visualização foi registrada na auditoria.</p>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Contas bancárias" />
          <CardBody>
            {(accounts.data ?? []).length === 0 ? <p className="text-sm text-muted">Nenhuma conta.</p> : (
              <ul className="divide-y divide-border text-sm">
                {(accounts.data ?? []).map((a) => (
                  <li key={a.id} className="flex justify-between gap-2 py-2">
                    <span className="min-w-0 truncate">{a.name}{a.bank ? <span className="text-muted"> · {a.bank}</span> : null} {a.is_archived && <Badge>Arquivada</Badge>}</span>
                    <Money cents={Number(a.current_balance_cents)} tone="auto" />
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Cartões de crédito" />
          <CardBody>
            {(cards.data ?? []).length === 0 ? <p className="text-sm text-muted">Nenhum cartão.</p> : (
              <ul className="divide-y divide-border text-sm">
                {(cards.data ?? []).map((c) => (
                  <li key={c.id} className="flex justify-between gap-2 py-2">
                    <span>{c.name}</span>
                    <span className="text-right text-xs text-muted">usado <Money cents={Number(c.used_cents)} /> de <Money cents={Number(c.limit_cents)} /></span>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader title="Contas pendentes" />
          {(bills.data ?? []).length === 0 ? <CardBody><p className="text-sm text-muted">Nenhuma conta pendente.</p></CardBody> : (
            <Table>
              <THead><tr><Th>Vencimento</Th><Th>Descrição</Th><Th>Tipo</Th><Th>Status</Th><Th className="text-right">Valor</Th></tr></THead>
              <tbody>
                {(bills.data ?? []).map((b) => (
                  <Tr key={b.id}>
                    <Td label="Vencimento" className="tabular">{formatDate(b.due_date)}</Td>
                    <Td label="Descrição">{b.description}</Td>
                    <Td label="Tipo">{b.kind === "payable" ? "A pagar" : "A receber"}</Td>
                    <Td label="Status"><Badge tone={b.effective_status === "overdue" ? "danger" : "neutral"}>{BILL_STATUS_LABELS[b.effective_status] ?? b.effective_status}</Badge></Td>
                    <Td label="Valor" className="text-right"><Money cents={Number(b.amount_cents)} /></Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader title="Últimos 50 lançamentos" />
          {(txs.data ?? []).length === 0 ? <CardBody><p className="text-sm text-muted">Nenhum lançamento.</p></CardBody> : (
            <Table>
              <THead><tr><Th>Data</Th><Th>Descrição</Th><Th>Categoria</Th><Th>Conta/Cartão</Th><Th>Status</Th><Th className="text-right">Valor</Th></tr></THead>
              <tbody>
                {(txs.data ?? []).map((t) => (
                  <Tr key={t.id}>
                    <Td label="Data" className="tabular">{formatDate(t.date)}</Td>
                    <Td label="Descrição">{t.description}</Td>
                    <Td label="Categoria">{(t.category as unknown as Named)?.name ?? "—"}</Td>
                    <Td label="Conta/Cartão">{(t.account as unknown as Named)?.name ?? (t.card as unknown as Named)?.name ?? "—"}</Td>
                    <Td label="Status">{TX_STATUS_LABELS[t.status]}</Td>
                    <Td label="Valor" className="text-right"><Money cents={t.type === "income" ? Number(t.amount_cents) : -Number(t.amount_cents)} tone="auto" /></Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      </div>
    </>
  );
}
