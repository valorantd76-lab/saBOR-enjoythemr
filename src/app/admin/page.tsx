import type { Metadata } from "next";
import Link from "next/link";
import { CalendarX2, UserCheck, UserPlus, UserX, Users, Layers } from "lucide-react";
import { PageHeader } from "@/components/ui/misc";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { requireSuperAdmin } from "@/server/auth/session";
import { getAdminDashboard } from "@/server/queries/admin";
import { formatDate, formatDateTime, todayISO } from "@/lib/dates";
import { formatCents } from "@/lib/money";
import { CountCard } from "@/features/admin/count-card";
import { AuditList } from "@/features/admin/audit-list";

export const metadata: Metadata = { title: "Visão geral" };

export default async function AdminDashboardPage() {
  const session = await requireSuperAdmin();
  const today = todayISO(session.profile.timezone);
  const d = await getAdminDashboard(today);
  const maxPlan = Math.max(1, ...d.plans.map((p) => p.count));
  const mrr = d.plans.reduce((s, p) => s + p.mrr, 0);
  return (
    <>
      <PageHeader title="Visão geral" description="Indicadores de clientes e assinaturas. Dados financeiros dos clientes são privados." />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <CountCard label="Total de clientes" value={d.totals.clients} icon={<Users className="h-4 w-4" />} href="/admin/clientes" hint={`${d.totals.admins} administrador(es)`} />
        <CountCard label="Clientes ativos" value={d.totals.active} icon={<UserCheck className="h-4 w-4" />} href="/admin/clientes?status=active" tone="success" />
        <CountCard label="Clientes suspensos" value={d.totals.suspended} icon={<UserX className="h-4 w-4" />} href="/admin/clientes?status=suspended" tone={d.totals.suspended ? "danger" : undefined} />
        <CountCard label="Novos (30 dias)" value={d.totals.new30} icon={<UserPlus className="h-4 w-4" />} href="/admin/clientes?ordem=created_at" />
        <CountCard label="Assinaturas ativas" value={d.totals.activeSubscriptions} icon={<Layers className="h-4 w-4" />} href="/admin/clientes?assinatura=active" />
        <CountCard label="Assinaturas vencidas" value={d.totals.expiredSubscriptions} icon={<CalendarX2 className="h-4 w-4" />} href="/admin/clientes?assinatura=expired" tone={d.totals.expiredSubscriptions ? "warning" : undefined} hint="Vencimento anterior a hoje" />
        <CountCard label="Em atraso" value={d.totals.pastDue} href="/admin/clientes?assinatura=past_due" tone={d.totals.pastDue ? "warning" : undefined} />
        <CountCard label="Receita recorrente (estimada)" value={formatCents(mrr)} hint="Mensal, pelos preços dos planos ativos" />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader title="Planos ativos" description="Assinaturas ativas ou em atraso por plano" action={<Link href="/admin/planos" className="text-xs font-medium text-primary hover:underline">Gerenciar</Link>} />
          <CardBody>
            {d.plans.length === 0 ? (
              <p className="text-sm text-muted">Nenhuma assinatura ativa.</p>
            ) : (
              <ul className="space-y-3">
                {d.plans.map((p) => (
                  <li key={p.name}>
                    <div className="mb-1 flex justify-between text-sm">
                      <span>{p.name}</span>
                      <span className="tabular text-muted">{p.count}</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden>
                      <div className="h-full rounded-full bg-[var(--chart-balance)]" style={{ width: `${(p.count / maxPlan) * 100}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Últimos cadastros" action={<Link href="/admin/clientes" className="text-xs font-medium text-primary hover:underline">Ver todos</Link>} />
          <CardBody>
            {d.latestSignups.length === 0 ? <p className="text-sm text-muted">Nenhum cliente cadastrado ainda.</p> : (
              <ul className="divide-y divide-border text-sm">
                {d.latestSignups.map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-2 py-2">
                    <Link href={`/admin/clientes/${c.id}`} className="min-w-0 hover:underline">
                      <p className="truncate font-medium">{c.full_name}</p>
                      <p className="truncate text-xs text-muted">{c.email}</p>
                    </Link>
                    <div className="shrink-0 text-right">
                      <p className="text-xs text-muted">{formatDate(c.created_at.slice(0, 10))}</p>
                      {c.status === "suspended" && <Badge tone="danger">Suspenso</Badge>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Últimos acessos" />
          <CardBody>
            {d.recentAccess.length === 0 ? <p className="text-sm text-muted">Sem acessos registrados.</p> : (
              <ul className="divide-y divide-border text-sm">
                {d.recentAccess.map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-2 py-2">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{c.full_name} {c.role === "super_admin" && <Badge tone="primary">Admin</Badge>}</p>
                      <p className="truncate text-xs text-muted">{c.email}</p>
                    </div>
                    <p className="shrink-0 text-xs text-muted tabular">{c.last_sign_in_at ? formatDateTime(c.last_sign_in_at) : "—"}</p>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>
      <Card className="mt-4">
        <CardHeader title="Atividade administrativa recente" action={<Link href="/admin/auditoria" className="text-xs font-medium text-primary hover:underline">Auditoria completa</Link>} />
        <CardBody><AuditList rows={d.recentAudit} /></CardBody>
      </Card>
    </>
  );
}
