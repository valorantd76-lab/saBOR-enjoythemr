import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/misc";
import { Card, CardBody } from "@/components/ui/card";
import { Money } from "@/components/ui/misc";
import { IncomeExpenseChart } from "@/components/charts/income-expense-chart";
import { BalanceChart } from "@/components/charts/balance-chart";
import { CategoryBars } from "@/components/charts/category-bars";
import { requireClient } from "@/server/auth/session";
import { createSupabaseServerClient } from "@/server/supabase/server";
import { getFormOptions } from "@/server/queries/options";
import { parseBillFilters } from "@/server/queries/bills";
import { buildReport, isReportKey, REPORTS } from "@/server/reports/build";
import { parseTransactionFilters } from "@/lib/validation/filters";
import { todayISO } from "@/lib/dates";
import { ReportFilters } from "@/features/reports/report-filters";
import { ReportTableView } from "@/features/reports/report-table";

export const metadata: Metadata = { title: "Relatórios" };

export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const session = await requireClient();
  const sp = await searchParams;
  const today = todayISO(session.profile.timezone);
  const report = isReportKey(sp.r) ? sp.r : "summary";
  const filters = parseTransactionFilters(sp, today);
  const supabase = await createSupabaseServerClient();
  const options = await getFormOptions();
  const accountName = filters.accountId ? options.allAccounts.find((a) => a.id === filters.accountId)?.name ?? null : null;
  const billFilters = report === "bills" ? parseBillFilters({ ...sp, status: sp.status ?? "all" }, today) : undefined;
  const table = await buildReport(supabase, report, filters, { billFilters, today, accountName });

  return (
    <>
      <PageHeader title="Relatórios" description="Análises com filtros e exportação em PDF, Excel e CSV." />
      <ReportFilters
        reports={REPORTS.map((r) => ({ key: r.key, label: r.label }))}
        report={report}
        period={filters.period.key}
        from={filters.period.from}
        to={filters.period.to}
        accounts={options.allAccounts}
        cards={options.cards}
      />
      {table.summary && (
        <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {table.summary.map((s) => (
            <Card key={s.label} className="p-4">
              <p className="text-xs text-muted">{s.label}</p>
              {s.type === "money" ? <Money cents={s.value} className="text-lg font-semibold" /> : <p className="text-lg font-semibold tabular">{s.value}</p>}
            </Card>
          ))}
        </div>
      )}
      {report === "summary" && table.rows.length > 0 && (
        <Card className="mb-4"><CardBody>
          <IncomeExpenseChart data={table.rows.map((r) => ({ label: String(r.period), income: Number(r.income), expense: Number(r.expense) }))} />
        </CardBody></Card>
      )}
      {report === "evolution" && table.rows.length > 0 && (
        <Card className="mb-4"><CardBody>
          <BalanceChart data={table.rows.map((r) => ({ label: String(r.period), balance: Number(r.balance) }))} height={260} />
        </CardBody></Card>
      )}
      {report === "categories" && table.rows.length > 0 && (
        <Card className="mb-4"><CardBody>
          <CategoryBars limit={10} data={table.rows.map((r, i) => ({ category_id: String(i), category_name: String(r.category), color: "var(--chart-expense)", total_cents: Number(r.total) }))} />
        </CardBody></Card>
      )}
      <Card>
        <div className="border-b border-border px-4 py-3">
          <h2 className="text-sm font-semibold">{table.title}</h2>
          <p className="text-xs text-muted">{table.subtitle}</p>
        </div>
        <ReportTableView table={table} />
      </Card>
    </>
  );
}
