import { Money } from "@/components/ui/misc";
import { formatDate } from "@/lib/dates";
import type { ReportColumn, ReportTable } from "@/lib/export/types";
import { cn } from "@/lib/utils";

function Cell({ value, col }: { value: unknown; col: ReportColumn }) {
  if (value === null || value === undefined || value === "") return <span className="text-muted">—</span>;
  if (col.type === "money") return <Money cents={Number(value)} tone={Number(value) < 0 ? "expense" : undefined} />;
  if (col.type === "date") return <>{formatDate(String(value))}</>;
  if (col.type === "percent") return <>{Number(value).toFixed(1).replace(".", ",")}%</>;
  return <>{String(value)}</>;
}

/** Tabela genérica de relatório (rola horizontalmente apenas dentro do cartão no celular). */
export function ReportTableView({ table }: { table: ReportTable }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] text-sm" data-testid="report-table">
        <thead>
          <tr className="border-b border-border">
            {table.columns.map((c) => (
              <th key={c.key} className={cn("px-4 py-2.5 text-xs font-medium text-muted uppercase", c.type === "text" ? "text-left" : "text-right")}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {table.rows.map((r, i) => (
            <tr key={i} className="hover:bg-surface-2/50">
              {table.columns.map((c) => (
                <td key={c.key} className={cn("px-4 py-2.5 tabular", c.type === "text" ? "text-left" : "text-right whitespace-nowrap")}>
                  <Cell value={r[c.key]} col={c} />
                </td>
              ))}
            </tr>
          ))}
          {table.rows.length === 0 && (
            <tr><td colSpan={table.columns.length} className="px-4 py-10 text-center text-muted">Nenhum dado no período selecionado.</td></tr>
          )}
        </tbody>
        {table.totals && table.rows.length > 0 && (
          <tfoot>
            <tr className="border-t-2 border-border bg-surface-2/60 font-semibold">
              {table.columns.map((c) => (
                <td key={c.key} className={cn("px-4 py-2.5 tabular", c.type === "text" ? "text-left" : "text-right whitespace-nowrap")}>
                  {table.totals![c.key] === undefined || table.totals![c.key] === null ? "" : <Cell value={table.totals![c.key]} col={c} />}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}
