import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { formatDate, formatMonth } from "@/lib/dates";
import { BILL_STATUS_LABELS, INVOICE_STATUS_LABELS, PAYMENT_METHOD_LABELS, TX_STATUS_LABELS, TX_TYPE_LABELS } from "@/lib/labels";
import type { TransactionFilters } from "@/lib/validation/filters";
import type { ReportTable } from "@/lib/export/types";
import { listTransactions } from "@/server/queries/transactions";
import { listBills, type BillFilters } from "@/server/queries/bills";

export const REPORTS = [
  { key: "summary", label: "Resultado (lucro/prejuízo)" },
  { key: "transactions", label: "Receitas e despesas" },
  { key: "cashflow", label: "Fluxo de caixa" },
  { key: "evolution", label: "Evolução financeira" },
  { key: "categories", label: "Por categoria" },
  { key: "accounts", label: "Histórico de contas" },
  { key: "cards", label: "Cartões e faturas" },
  { key: "bills", label: "Contas a pagar e receber" },
] as const;

export type ReportKey = (typeof REPORTS)[number]["key"];

export function isReportKey(v: string | undefined): v is ReportKey {
  return REPORTS.some((r) => r.key === v);
}

const n = (v: unknown) => Number(v ?? 0);

/**
 * Monta um relatório a partir dos filtros. Usado tanto pela tela quanto pela
 * exportação: o arquivo exportado é sempre idêntico ao que está na tela.
 */
export async function buildReport(
  supabase: SupabaseClient,
  key: ReportKey,
  f: TransactionFilters,
  extra: { billFilters?: BillFilters; today: string; accountName?: string | null },
): Promise<ReportTable> {
  const p = f.period;
  const subtitle = `Período: ${formatDate(p.from)} a ${formatDate(p.to)}${extra.accountName ? ` · Conta: ${extra.accountName}` : ""}`;
  const bucket = p.bucket;
  const label = (d: string) => (bucket === "month" ? formatMonth(d, true) : formatDate(d));

  switch (key) {
    case "summary": {
      const [{ data: ts }, { data: sum }] = await Promise.all([
        supabase.rpc("fin_timeseries", { p_from: p.from, p_to: p.to, p_bucket: bucket, p_account: f.accountId }),
        supabase.rpc("fin_summary", { p_from: p.from, p_to: p.to, p_account: f.accountId }),
      ]);
      const s = (sum?.[0] ?? {}) as Record<string, number>;
      const rows = (ts ?? []).map((r: Record<string, string | number>) => ({
        period: label(String(r.bucket)), income: n(r.income_cents), expense: n(r.expense_cents), net: n(r.net_cents),
      }));
      return {
        title: "Resultado líquido", subtitle,
        columns: [
          { key: "period", label: "Período", type: "text" },
          { key: "income", label: "Receitas", type: "money" },
          { key: "expense", label: "Despesas", type: "money" },
          { key: "net", label: "Resultado", type: "money" },
        ],
        rows,
        totals: { period: "Total", income: n(s.income_cents), expense: n(s.expense_cents), net: n(s.net_cents) },
        summary: [
          { label: "Receitas", value: n(s.income_cents), type: "money" },
          { label: "Despesas", value: n(s.expense_cents), type: "money" },
          { label: "Resultado", value: n(s.net_cents), type: "money" },
          { label: "Lançamentos", value: n(s.transaction_count), type: "number" },
        ],
      };
    }
    case "transactions": {
      const { rows } = await listTransactions(supabase, f, { all: true });
      let inc = 0;
      let exp = 0;
      const out = rows.map((t) => {
        const amount = n(t.amount_cents);
        if (t.status === "paid") {
          if (t.type === "income") inc += amount;
          else exp += amount;
        }
        return {
          date: t.date,
          description: t.installment_total && t.installment_total > 1 ? `${t.description} (${t.installment_number}/${t.installment_total})` : t.description,
          type: TX_TYPE_LABELS[t.type],
          category: t.category?.name ?? "Sem categoria",
          source: t.card ? `Cartão ${t.card.name}` : t.account?.name ?? "",
          method: t.payment_method ? PAYMENT_METHOD_LABELS[t.payment_method] : "",
          status: TX_STATUS_LABELS[t.status],
          amount: t.type === "income" ? amount : -amount,
        };
      });
      return {
        title: f.type === "income" ? "Relatório de receitas" : f.type === "expense" ? "Relatório de despesas" : "Receitas e despesas",
        subtitle,
        columns: [
          { key: "date", label: "Data", type: "date" },
          { key: "description", label: "Descrição", type: "text" },
          { key: "type", label: "Tipo", type: "text" },
          { key: "category", label: "Categoria", type: "text" },
          { key: "source", label: "Conta/Cartão", type: "text" },
          { key: "method", label: "Forma", type: "text" },
          { key: "status", label: "Status", type: "text" },
          { key: "amount", label: "Valor", type: "money" },
        ],
        rows: out,
        totals: { date: null, description: "Resultado (efetivados)", amount: inc - exp },
        summary: [
          { label: "Receitas efetivadas", value: inc, type: "money" },
          { label: "Despesas efetivadas", value: exp, type: "money" },
          { label: "Resultado", value: inc - exp, type: "money" },
          { label: "Registros", value: out.length, type: "number" },
        ],
      };
    }
    case "cashflow": {
      const { data } = await supabase.rpc("fin_cashflow", { p_from: p.from, p_to: p.to, p_bucket: bucket, p_account: f.accountId });
      let acc = 0;
      let tin = 0;
      let tout = 0;
      const rows = (data ?? []).map((r: Record<string, string | number>) => {
        acc += n(r.net_cents);
        tin += n(r.inflow_cents);
        tout += n(r.outflow_cents);
        return { period: label(String(r.bucket)), inflow: n(r.inflow_cents), outflow: n(r.outflow_cents), net: n(r.net_cents), accumulated: acc };
      });
      return {
        title: "Fluxo de caixa", subtitle: `${subtitle} · Regime de caixa (inclui pagamentos de fatura)`,
        columns: [
          { key: "period", label: "Período", type: "text" },
          { key: "inflow", label: "Entradas", type: "money" },
          { key: "outflow", label: "Saídas", type: "money" },
          { key: "net", label: "Saldo do período", type: "money" },
          { key: "accumulated", label: "Acumulado", type: "money" },
        ],
        rows,
        totals: { period: "Total", inflow: tin, outflow: tout, net: tin - tout, accumulated: acc },
        summary: [
          { label: "Entradas", value: tin, type: "money" },
          { label: "Saídas", value: tout, type: "money" },
          { label: "Saldo", value: tin - tout, type: "money" },
        ],
      };
    }
    case "evolution": {
      const { data } = await supabase.rpc("fin_balance_series", { p_from: p.from, p_to: p.to, p_bucket: bucket, p_account: f.accountId });
      let prev: number | null = null;
      const rows = (data ?? []).map((r: Record<string, string | number>) => {
        const bal = n(r.balance_cents);
        const change: number | null = prev === null ? null : bal - prev;
        prev = bal;
        return { period: label(String(r.bucket)), balance: bal, change };
      });
      const first = rows[0]?.balance ?? 0;
      const last = rows.at(-1)?.balance ?? 0;
      return {
        title: "Evolução financeira", subtitle: `${subtitle} · Saldo ao final de cada período`,
        columns: [
          { key: "period", label: "Período", type: "text" },
          { key: "balance", label: "Saldo", type: "money" },
          { key: "change", label: "Variação", type: "money" },
        ],
        rows,
        summary: [
          { label: "Saldo inicial do período", value: first, type: "money" },
          { label: "Saldo final", value: last, type: "money" },
          { label: "Variação", value: last - first, type: "money" },
        ],
      };
    }
    case "categories": {
      const type = f.type ?? "expense";
      const { data } = await supabase.rpc("fin_by_category", { p_from: p.from, p_to: p.to, p_type: type, p_account: f.accountId });
      const list = (data ?? []) as Array<{ category_name: string; total_cents: number; transaction_count: number }>;
      const total = list.reduce((s, r) => s + n(r.total_cents), 0);
      return {
        title: type === "income" ? "Receitas por categoria" : "Despesas por categoria", subtitle,
        columns: [
          { key: "category", label: "Categoria", type: "text" },
          { key: "count", label: "Lançamentos", type: "number" },
          { key: "total", label: "Total", type: "money" },
          { key: "share", label: "Participação", type: "percent" },
        ],
        rows: list.map((r) => ({ category: r.category_name, count: n(r.transaction_count), total: n(r.total_cents), share: total ? (n(r.total_cents) / total) * 100 : 0 })),
        totals: { category: "Total", count: list.reduce((s, r) => s + n(r.transaction_count), 0), total, share: total ? 100 : 0 },
      };
    }
    case "accounts": {
      const { data: accounts } = await supabase.from("v_account_balances").select("*").order("name");
      const accs = (accounts ?? []).filter((a) => !f.accountId || a.id === f.accountId);
      const rows = await Promise.all(
        accs.map(async (a) => {
          const [{ data: end }, { data: cf }] = await Promise.all([
            supabase.rpc("fin_balance_series", { p_from: p.to, p_to: p.to, p_bucket: "day", p_account: a.id }),
            supabase.rpc("fin_cashflow", { p_from: p.from, p_to: p.to, p_bucket: "month", p_account: a.id }),
          ]);
          const inflow = (cf ?? []).reduce((s: number, r: Record<string, number>) => s + n(r.inflow_cents), 0);
          const outflow = (cf ?? []).reduce((s: number, r: Record<string, number>) => s + n(r.outflow_cents), 0);
          const endBal = n(end?.[0]?.balance_cents);
          return {
            account: a.is_archived ? `${a.name} (arquivada)` : a.name,
            // saldo no fim do dia anterior ao período = saldo final - entradas + saídas
            opening: endBal - inflow + outflow,
            inflow, outflow, closing: endBal, current: n(a.current_balance_cents),
          };
        }),
      );
      return {
        title: "Histórico de contas", subtitle: `${subtitle} · Inclui transferências e pagamentos de fatura`,
        columns: [
          { key: "account", label: "Conta", type: "text" },
          { key: "opening", label: "Saldo inicial", type: "money" },
          { key: "inflow", label: "Entradas", type: "money" },
          { key: "outflow", label: "Saídas", type: "money" },
          { key: "closing", label: "Saldo final", type: "money" },
          { key: "current", label: "Saldo atual", type: "money" },
        ],
        rows,
        totals: {
          account: "Total",
          opening: rows.reduce((s, r) => s + r.opening, 0),
          inflow: rows.reduce((s, r) => s + r.inflow, 0),
          outflow: rows.reduce((s, r) => s + r.outflow, 0),
          closing: rows.reduce((s, r) => s + r.closing, 0),
          current: rows.reduce((s, r) => s + r.current, 0),
        },
      };
    }
    case "cards": {
      let q = supabase.from("v_card_invoices").select("*, card:credit_cards(name)").gte("due_date", p.from).lte("due_date", p.to).order("due_date");
      if (f.cardId) q = q.eq("card_id", f.cardId);
      const { data } = await q;
      const rows = (data ?? []).map((i) => ({
        card: (i.card as { name: string } | null)?.name ?? "",
        reference: formatMonth(i.reference_month, true),
        closing: i.closing_date,
        due: i.due_date,
        total: n(i.total_cents),
        paid: n(i.paid_cents),
        remaining: n(i.remaining_cents),
        status: INVOICE_STATUS_LABELS[i.status as string] ?? i.status,
      }));
      return {
        title: "Cartões de crédito — faturas", subtitle: `${subtitle} · Faturas com vencimento no período`,
        columns: [
          { key: "card", label: "Cartão", type: "text" },
          { key: "reference", label: "Fatura", type: "text" },
          { key: "closing", label: "Fechamento", type: "date" },
          { key: "due", label: "Vencimento", type: "date" },
          { key: "total", label: "Total", type: "money" },
          { key: "paid", label: "Pago", type: "money" },
          { key: "remaining", label: "Em aberto", type: "money" },
          { key: "status", label: "Status", type: "text" },
        ],
        rows,
        totals: {
          card: "Total", total: rows.reduce((s, r) => s + r.total, 0), paid: rows.reduce((s, r) => s + r.paid, 0),
          remaining: rows.reduce((s, r) => s + r.remaining, 0),
        },
      };
    }
    case "bills": {
      const bf: BillFilters = extra.billFilters ?? { kind: "payable", status: "all", from: p.from, to: p.to };
      const bills = await listBills(supabase, bf, extra.today);
      const { data: cats } = await supabase.from("categories").select("id,name");
      const catName = new Map((cats ?? []).map((c) => [c.id, c.name]));
      const rows = bills.map((b) => ({
        due: b.due_date,
        description: b.description,
        category: b.category_id ? catName.get(b.category_id) ?? "" : "Sem categoria",
        status: BILL_STATUS_LABELS[b.effective_status],
        paid_at: b.paid_at,
        amount: b.status === "paid" ? n(b.paid_amount_cents) : n(b.amount_cents),
      }));
      const pending = bills.filter((b) => b.status === "pending").reduce((s, b) => s + n(b.amount_cents), 0);
      const paid = bills.filter((b) => b.status === "paid").reduce((s, b) => s + n(b.paid_amount_cents), 0);
      return {
        title: bf.kind === "payable" ? "Contas a pagar" : "Contas a receber",
        subtitle: `Vencimentos de ${formatDate(bf.from)} a ${formatDate(bf.to)}`,
        columns: [
          { key: "due", label: "Vencimento", type: "date" },
          { key: "description", label: "Descrição", type: "text" },
          { key: "category", label: "Categoria", type: "text" },
          { key: "status", label: "Status", type: "text" },
          { key: "paid_at", label: "Pago em", type: "date" },
          { key: "amount", label: "Valor", type: "money" },
        ],
        rows,
        totals: { due: null, description: "Total", amount: rows.reduce((s, r) => s + r.amount, 0) },
        summary: [
          { label: "Pendente", value: pending, type: "money" },
          { label: "Pago/recebido", value: paid, type: "money" },
          { label: "Vencidas", value: bills.filter((b) => b.effective_status === "overdue").length, type: "number" },
        ],
      };
    }
  }
}
