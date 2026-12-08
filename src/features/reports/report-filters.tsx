"use client";

import { Select } from "@/components/ui/input";
import { PeriodFilter } from "@/components/ui/period-filter";
import { ExportMenu } from "../shared/export-menu";
import { useUrlState } from "../shared/url-state";
import type { Option } from "../shared/options";

export function ReportFilters({ reports, report, period, from, to, accounts, cards }: {
  reports: { key: string; label: string }[];
  report: string;
  period: string;
  from: string;
  to: string;
  accounts: Option[];
  cards: Option[];
}) {
  const { set, params, query } = useUrlState();
  const showAccount = ["summary", "transactions", "cashflow", "evolution", "categories", "accounts"].includes(report);
  const showType = ["transactions", "categories"].includes(report);
  return (
    <div className="mb-4 space-y-3">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Select aria-label="Relatório" value={report} onChange={(e) => set({ r: e.target.value, tipo: null, status: null })} className="lg:w-72">
          {reports.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
        </Select>
        <ExportMenu report={report} query={query} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {report !== "bills" && <PeriodFilter from={from} to={to} period={period} />}
        {showAccount && (
          <Select aria-label="Conta" value={params.get("conta") ?? ""} onChange={(e) => set({ conta: e.target.value })} className="w-full sm:w-52">
            <option value="">Todas as contas</option>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </Select>
        )}
        {showType && (
          <Select aria-label="Tipo" value={params.get("tipo") ?? (report === "categories" ? "expense" : "")} onChange={(e) => set({ tipo: e.target.value })} className="w-full sm:w-44">
            {report === "transactions" && <option value="">Receitas e despesas</option>}
            <option value="expense">Despesas</option>
            <option value="income">Receitas</option>
          </Select>
        )}
        {report === "cards" && (
          <Select aria-label="Cartão" value={params.get("cartao") ?? ""} onChange={(e) => set({ cartao: e.target.value })} className="w-full sm:w-52">
            <option value="">Todos os cartões</option>
            {cards.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        )}
        {report === "bills" && (
          <>
            <Select aria-label="Tipo de conta" value={params.get("tipo") ?? "payable"} onChange={(e) => set({ tipo: e.target.value })} className="w-full sm:w-44">
              <option value="payable">A pagar</option>
              <option value="receivable">A receber</option>
            </Select>
            <Select aria-label="Status" value={params.get("status") ?? "all"} onChange={(e) => set({ status: e.target.value })} className="w-full sm:w-44">
              <option value="all">Todas</option>
              <option value="open">Em aberto</option>
              <option value="overdue">Vencidas</option>
              <option value="paid">Pagas</option>
              <option value="cancelled">Canceladas</option>
            </Select>
            <input type="date" aria-label="De" className="h-10 rounded-lg border border-border bg-surface px-3 text-sm sm:h-9" value={params.get("de") ?? ""} onChange={(e) => set({ de: e.target.value })} />
            <input type="date" aria-label="Até" className="h-10 rounded-lg border border-border bg-surface px-3 text-sm sm:h-9" value={params.get("ate") ?? ""} onChange={(e) => set({ ate: e.target.value })} />
          </>
        )}
      </div>
    </div>
  );
}
