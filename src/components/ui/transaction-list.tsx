import { ArrowDownLeft, ArrowUpRight, CreditCard } from "lucide-react";
import { formatDate } from "@/lib/dates";
import { Money } from "./misc";
import { Badge } from "./badge";

export interface TxListItem {
  id: string;
  type: "income" | "expense";
  description: string;
  amount_cents: number;
  date: string;
  status: "paid" | "pending";
  category?: { name: string; color: string } | null;
  account?: { name: string } | null;
  card?: { name: string } | null;
  installment_number?: number | null;
  installment_total?: number | null;
}

export function TransactionList({ items }: { items: TxListItem[] }) {
  return (
    <ul className="divide-y divide-border">
      {items.map((t) => (
        <li key={t.id} className="flex items-center gap-3 py-3">
          <span
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
            style={{ background: `color-mix(in oklab, ${t.category?.color ?? "#94a3b8"} 15%, transparent)`, color: t.category?.color ?? "#64748b" }}
            aria-hidden
          >
            {t.card ? <CreditCard className="h-4 w-4" /> : t.type === "income" ? <ArrowDownLeft className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">
              {t.description}
              {t.installment_total && t.installment_total > 1 ? (
                <span className="ml-1.5 text-xs font-normal text-muted">{t.installment_number}/{t.installment_total}</span>
              ) : null}
            </p>
            <p className="truncate text-xs text-muted">
              {formatDate(t.date)} · {t.category?.name ?? "Sem categoria"} · {t.card?.name ?? t.account?.name ?? "—"}
            </p>
          </div>
          <div className="flex flex-col items-end gap-0.5">
            <Money cents={t.type === "income" ? t.amount_cents : -t.amount_cents} tone={t.type === "income" ? "income" : "expense"} signed className="text-sm font-medium" />
            {t.status === "pending" && <Badge tone="warning">Pendente</Badge>}
          </div>
        </li>
      ))}
    </ul>
  );
}
