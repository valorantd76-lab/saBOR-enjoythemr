"use client";

import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export const SWATCHES = [
  "#6366f1", "#8b5cf6", "#ec4899", "#ef4444", "#f97316", "#f59e0b",
  "#10b981", "#14b8a6", "#06b6d4", "#0ea5e9", "#64748b", "#0f172a",
];

export function ColorPicker({ value, onChange, id }: { value: string; onChange: (v: string) => void; id?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2" id={id} role="radiogroup" aria-label="Cor">
      {SWATCHES.map((c) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={value === c}
          aria-label={c}
          onClick={() => onChange(c)}
          className={cn(
            "flex h-8 w-8 items-center justify-center rounded-full ring-offset-2 ring-offset-surface transition",
            value === c && "ring-2 ring-foreground",
          )}
          style={{ background: c }}
        >
          {value === c && <Check className="h-4 w-4 text-white" />}
        </button>
      ))}
      <input
        type="color"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-8 w-10 cursor-pointer rounded border border-border bg-transparent"
        aria-label="Cor personalizada"
      />
    </div>
  );
}
