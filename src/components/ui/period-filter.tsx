"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { PERIOD_OPTIONS } from "@/lib/periods";
import { Input, Select } from "./input";
import { Button } from "./button";

/** Filtro de período sincronizado com a URL (?period=&from=&to=). */
export function PeriodFilter({ from, to, period }: { from: string; to: string; period: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const [custom, setCustom] = useState({ from, to });

  const push = (next: Record<string, string | null>) => {
    const sp = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(next)) {
      if (v === null) sp.delete(k);
      else sp.set(k, v);
    }
    sp.delete("page");
    start(() => router.push(`${pathname}?${sp.toString()}`, { scroll: false }));
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select
        aria-label="Período"
        value={period}
        className="w-full sm:w-44"
        onChange={(e) => {
          const v = e.target.value;
          if (v === "custom") push({ period: "custom", from: custom.from, to: custom.to });
          else push({ period: v, from: null, to: null });
        }}
      >
        {PERIOD_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </Select>
      {period === "custom" && (
        <form
          className="flex w-full flex-wrap items-center gap-2 sm:w-auto"
          onSubmit={(e) => {
            e.preventDefault();
            push({ period: "custom", from: custom.from, to: custom.to });
          }}
        >
          <Input type="date" aria-label="De" value={custom.from} onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} className="flex-1 sm:w-38" />
          <Input type="date" aria-label="Até" value={custom.to} onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} className="flex-1 sm:w-38" />
          <Button type="submit" variant="outline">Aplicar</Button>
        </form>
      )}
      {pending && <Loader2 className="h-4 w-4 animate-spin text-muted" aria-label="Carregando" />}
    </div>
  );
}
