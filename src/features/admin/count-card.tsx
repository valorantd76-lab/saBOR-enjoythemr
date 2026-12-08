import type { ReactNode } from "react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/** Indicador numérico (contagem) com link opcional para a lista filtrada. */
export function CountCard({ label, value, hint, href, icon, tone }: { label: string; value: number | string; hint?: ReactNode; href?: string; icon?: ReactNode; tone?: "warning" | "danger" | "success" }) {
  const body = (
    <Card className={cn("h-full p-4 sm:p-5", href && "transition-colors hover:border-primary/40")}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-muted sm:text-sm">{label}</p>
        {icon && <span className="text-muted">{icon}</span>}
      </div>
      <p className={cn("tabular mt-2 text-2xl font-semibold tracking-tight", tone === "warning" && "text-warning", tone === "danger" && "text-danger", tone === "success" && "text-success")}>{value}</p>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </Card>
  );
  return href ? <Link href={href} className="block rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-primary">{body}</Link> : body;
}
