import { formatCents } from "@/lib/money";

export interface CategoryTotal {
  category_id: string | null;
  category_name: string;
  color: string;
  total_cents: number;
}

/** Barras horizontais ordenadas (magnitude por categoria). */
export function CategoryBars({ data, limit = 8 }: { data: CategoryTotal[]; limit?: number }) {
  const total = data.reduce((s, d) => s + Number(d.total_cents), 0);
  const max = Math.max(1, ...data.map((d) => Number(d.total_cents)));
  const rows = data.slice(0, limit);
  const rest = data.slice(limit).reduce((s, d) => s + Number(d.total_cents), 0);
  return (
    <ul className="space-y-3">
      {rows.map((d) => {
        const v = Number(d.total_cents);
        return (
          <li key={d.category_id ?? "none"}>
            <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
              <span className="flex min-w-0 items-center gap-2">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: d.color }} aria-hidden />
                <span className="truncate">{d.category_name}</span>
              </span>
              <span className="tabular shrink-0 text-muted">
                <span className="font-medium text-foreground">{formatCents(v)}</span> · {total ? ((v / total) * 100).toFixed(0) : 0}%
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-surface-2">
              <div className="h-full rounded-full" style={{ width: `${(v / max) * 100}%`, background: "var(--chart-expense)" }} />
            </div>
          </li>
        );
      })}
      {rest > 0 && (
        <li className="flex justify-between text-sm text-muted">
          <span>Outras categorias</span>
          <span className="tabular">{formatCents(rest)}</span>
        </li>
      )}
    </ul>
  );
}
