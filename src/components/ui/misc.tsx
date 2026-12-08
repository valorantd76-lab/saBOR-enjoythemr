import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { formatCents } from "@/lib/money";

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center px-6 py-12 text-center", className)}>
      {icon && <div className="mb-3 rounded-xl bg-surface-2 p-3 text-muted">{icon}</div>}
      <p className="text-sm font-medium">{title}</p>
      {description && <p className="mt-1 max-w-sm text-sm text-muted">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Money({
  cents,
  className,
  signed,
  tone,
}: {
  cents: number | string | null | undefined;
  className?: string;
  /** mostra + / - */
  signed?: boolean;
  tone?: "auto" | "income" | "expense";
}) {
  const n = Number(cents ?? 0);
  const color =
    tone === "income"
      ? "text-success"
      : tone === "expense"
        ? "text-danger"
        : tone === "auto"
          ? n < 0
            ? "text-danger"
            : n > 0
              ? "text-success"
              : ""
          : "";
  const prefix = signed && n > 0 ? "+" : "";
  return <span className={cn("tabular whitespace-nowrap", color, className)}>{prefix}{formatCents(n)}</span>;
}

export function Progress({ value, color, className, label }: { value: number; color?: string; className?: string; label?: string }) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div
      className={cn("h-2 w-full overflow-hidden rounded-full bg-surface-2", className)}
      role="progressbar"
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
    >
      <div className="h-full rounded-full transition-all duration-500" style={{ width: `${pct}%`, background: color ?? "var(--primary)" }} />
    </div>
  );
}

export function ColorDot({ color, className }: { color: string; className?: string }) {
  return <span className={cn("inline-block h-2.5 w-2.5 shrink-0 rounded-full", className)} style={{ background: color }} aria-hidden />;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-md bg-surface-2", className)} />;
}
