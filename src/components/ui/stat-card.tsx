import type { ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatCents, percentChange } from "@/lib/money";
import { Card } from "./card";

export function StatCard({
  label,
  cents,
  icon,
  previous,
  invertDelta,
  hint,
  tone,
  testId,
}: {
  label: string;
  cents: number;
  icon?: ReactNode;
  previous?: number;
  /** para despesas: aumento é ruim */
  invertDelta?: boolean;
  hint?: ReactNode;
  tone?: "income" | "expense" | "auto";
  testId?: string;
}) {
  const delta = previous === undefined ? null : percentChange(cents, previous);
  const good = delta === null ? null : invertDelta ? delta <= 0 : delta >= 0;
  const color =
    tone === "income" ? "text-success" : tone === "expense" ? "text-danger" : tone === "auto" && cents < 0 ? "text-danger" : "";
  return (
    <Card className="p-4 sm:p-5" data-testid={testId}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-muted sm:text-sm">{label}</p>
        {icon && <span className="text-muted">{icon}</span>}
      </div>
      <p className={cn("tabular mt-2 text-lg font-semibold tracking-tight sm:text-2xl", color)} data-value={cents}>
        {formatCents(cents)}
      </p>
      <div className="mt-1 min-h-4 text-xs text-muted">
        {delta !== null ? (
          <span className={cn("inline-flex items-center gap-0.5 font-medium", good ? "text-success" : "text-danger")}>
            {delta >= 0 ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}
            {Math.abs(delta).toFixed(1)}%
            <span className="ml-1 font-normal text-muted">vs. período anterior</span>
          </span>
        ) : previous !== undefined ? (
          <span>Sem base de comparação</span>
        ) : (
          hint
        )}
      </div>
    </Card>
  );
}
