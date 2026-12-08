import { formatDateTime } from "@/lib/dates";
import { formatCents } from "@/lib/money";

const ENTITY: Record<string, string> = {
  transactions: "Lançamento",
  bank_accounts: "Conta bancária",
  credit_cards: "Cartão",
  card_purchases: "Compra no cartão",
  invoice_payments: "Pagamento de fatura",
  bills: "Conta a pagar/receber",
  transfers: "Transferência",
  categories: "Categoria",
  budgets: "Orçamento",
  goals: "Meta",
  goal_contributions: "Aporte em meta",
};
const ACTION: Record<string, string> = { insert: "criado", update: "alterado", delete: "excluído" };

export interface ActivityRow {
  id: number;
  entity: string;
  action: string;
  summary: { description?: string; amount_cents?: number; date?: string };
  created_at: string;
  actor_id: string | null;
}

export function ActivityList({ rows, ownerId }: { rows: ActivityRow[]; ownerId: string }) {
  if (rows.length === 0) return <p className="text-sm text-muted">Nenhuma atividade registrada ainda.</p>;
  return (
    <ul className="divide-y divide-border text-sm" data-testid="activity-list">
      {rows.map((r) => (
        <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-2">
          <p className="min-w-0">
            <span className="font-medium">{ENTITY[r.entity] ?? r.entity}</span> {ACTION[r.action] ?? r.action}
            {r.summary.description ? <span className="text-muted"> · {r.summary.description}</span> : null}
            {typeof r.summary.amount_cents === "number" ? <span className="text-muted tabular"> · {formatCents(r.summary.amount_cents)}</span> : null}
            {r.actor_id && r.actor_id !== ownerId ? <span className="text-warning"> · por outro usuário</span> : null}
          </p>
          <time className="text-xs text-muted tabular" dateTime={r.created_at}>{formatDateTime(r.created_at)}</time>
        </li>
      ))}
    </ul>
  );
}
