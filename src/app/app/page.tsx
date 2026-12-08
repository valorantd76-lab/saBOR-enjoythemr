import type { Metadata } from "next";
import Link from "next/link";
import { ArrowDownCircle, ArrowUpCircle, CalendarClock, Landmark, Scale, Wallet } from "lucide-react";
import { PageHeader, EmptyState, Money } from "@/components/ui/misc";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { StatCard } from "@/components/ui/stat-card";
import { PeriodFilter } from "@/components/ui/period-filter";
import { IncomeExpenseChart } from "@/components/charts/income-expense-chart";
import { BalanceChart } from "@/components/charts/balance-chart";
import { CategoryBars } from "@/components/charts/category-bars";
import { TransactionList } from "@/components/ui/transaction-list";
import { requireClient } from "@/server/auth/session";
import { getDashboardData } from "@/server/queries/dashboard";
import { resolvePeriod } from "@/lib/periods";
import { formatDate, formatMonth, todayISO } from "@/lib/dates";
import { formatCents } from "@/lib/money";
import { buttonClasses } from "@/components/ui/button";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const session = await requireClient();
  const sp = await searchParams;
  const today = todayISO(session.profile.timezone);
  const period = resolvePeriod(sp, today);
  const d = await getDashboardData(period, today);
  const firstName = session.profile.full_name.split(" ")[0];

  return (
    <>
      <PageHeader
        title={`Olá, ${firstName}`}
        description={`${period.label}: ${formatDate(period.from)} – ${formatDate(period.to)}`}
        actions={<PeriodFilter from={period.from} to={period.to} period={period.key} />}
      />

      {d.accountCount === 0 && (
        <Card className="mb-6 border-dashed">
          <EmptyState
            icon={<Landmark className="h-5 w-5" />}
            title="Comece cadastrando uma conta bancária"
            description="Seus saldos, receitas e despesas aparecerão aqui assim que você registrar as primeiras movimentações."
            action={<Link href="/app/contas" className={buttonClasses()}>Cadastrar conta</Link>}
          />
        </Card>
      )}

      <section className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4" aria-label="Indicadores">
        <StatCard testId="kpi-balance" label="Saldo total" cents={d.totalBalance} icon={<Wallet className="h-4 w-4" />} tone="auto"
          hint={<>Previsto: <span className="tabular">{formatCents(d.projectedBalance)}</span></>} />
        <StatCard testId="kpi-income" label="Receitas" cents={d.current.income_cents} previous={d.previous.income_cents} icon={<ArrowDownCircle className="h-4 w-4" />} />
        <StatCard testId="kpi-expense" label="Despesas" cents={d.current.expense_cents} previous={d.previous.expense_cents} invertDelta icon={<ArrowUpCircle className="h-4 w-4" />} />
        <StatCard testId="kpi-net" label="Resultado líquido" cents={d.current.net_cents} previous={d.previous.net_cents} tone="auto" icon={<Scale className="h-4 w-4" />} />
      </section>

      <section className="mt-3 grid grid-cols-1 gap-3 sm:mt-4 sm:grid-cols-2 sm:gap-4">
        <Link href="/app/contas-a-pagar?tipo=payable" className="block">
          <Card className="flex items-center gap-4 p-4 transition-colors hover:bg-surface-2/50 sm:p-5" data-testid="kpi-payable">
            <span className="rounded-lg bg-danger/10 p-2.5 text-danger"><CalendarClock className="h-5 w-5" /></span>
            <div className="min-w-0 flex-1">
              <p className="text-sm text-muted">Contas a pagar</p>
              <p className="tabular text-lg font-semibold">{formatCents(d.payable.total)}</p>
            </div>
            <div className="text-right text-xs text-muted">
              {d.payable.count} pendente(s)
              {d.payable.overdue > 0 && <p className="font-medium text-danger">{d.payable.overdue} vencida(s)</p>}
            </div>
          </Card>
        </Link>
        <Link href="/app/contas-a-pagar?tipo=receivable" className="block">
          <Card className="flex items-center gap-4 p-4 transition-colors hover:bg-surface-2/50 sm:p-5" data-testid="kpi-receivable">
            <span className="rounded-lg bg-success/10 p-2.5 text-success"><CalendarClock className="h-5 w-5" /></span>
            <div className="min-w-0 flex-1">
              <p className="text-sm text-muted">Contas a receber</p>
              <p className="tabular text-lg font-semibold">{formatCents(d.receivable.total)}</p>
            </div>
            <div className="text-right text-xs text-muted">
              {d.receivable.count} pendente(s)
              {d.receivable.overdue > 0 && <p className="font-medium text-danger">{d.receivable.overdue} atrasada(s)</p>}
            </div>
          </Card>
        </Link>
      </section>

      <section className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Receitas e despesas" description="Lançamentos efetivados no período" />
          <CardBody><IncomeExpenseChart data={d.series} /></CardBody>
        </Card>
        <Card>
          <CardHeader title="Despesas por categoria" description="Distribuição no período" />
          <CardBody>
            {d.byCategory.length ? <CategoryBars data={d.byCategory} limit={6} /> : <EmptyState title="Sem despesas no período" className="py-8" />}
          </CardBody>
        </Card>
      </section>

      <section className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Evolução financeira" description="Saldo consolidado das contas ao longo do tempo" />
          <CardBody><BalanceChart data={d.balance} /></CardBody>
        </Card>
        <Card>
          <CardHeader
            title="Últimas movimentações"
            action={<Link href="/app/lancamentos" className="text-xs font-medium text-primary hover:underline">Ver todas</Link>}
          />
          <CardBody className="pt-1">
            {d.recent.length ? <TransactionList items={d.recent} /> : <EmptyState title="Nenhuma movimentação ainda" className="py-8" />}
          </CardBody>
        </Card>
      </section>

      <Card className="mt-4">
        <CardHeader title="Comparação com meses anteriores" description="Últimos 6 meses" />
        <CardBody className="overflow-x-auto pt-2">
          <table className="w-full min-w-[480px] text-sm">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="py-2 font-medium">Mês</th>
                <th className="py-2 text-right font-medium">Receitas</th>
                <th className="py-2 text-right font-medium">Despesas</th>
                <th className="py-2 text-right font-medium">Resultado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {d.monthly.map((m) => (
                <tr key={m.month}>
                  <td className="py-2.5">{formatMonth(m.month, true)}</td>
                  <td className="py-2.5 text-right"><Money cents={m.income} /></td>
                  <td className="py-2.5 text-right"><Money cents={m.expense} /></td>
                  <td className="py-2.5 text-right font-medium"><Money cents={m.net} tone="auto" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardBody>
      </Card>
    </>
  );
}
