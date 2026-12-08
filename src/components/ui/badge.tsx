import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type Tone = "neutral" | "success" | "danger" | "warning" | "info" | "primary";
const tones: Record<Tone, string> = {
  neutral: "bg-surface-2 text-muted border-border",
  success: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20",
  danger: "bg-red-500/10 text-red-700 dark:text-red-300 border-red-500/20",
  warning: "bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-500/20",
  info: "bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/20",
  primary: "bg-primary/10 text-primary border-primary/20",
};

export function Badge({ tone = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap", tones[tone], className)}>
      {children}
    </span>
  );
}
