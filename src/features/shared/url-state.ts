"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";

/** Atualiza parâmetros da URL (filtros) preservando os demais. */
export function useUrlState() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const set = (next: Record<string, string | null | undefined>, opts: { resetPage?: boolean } = { resetPage: true }) => {
    const sp = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(next)) {
      if (v === null || v === undefined || v === "") sp.delete(k);
      else sp.set(k, v);
    }
    if (opts.resetPage) sp.delete("page");
    const qs = sp.toString();
    start(() => router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
  };
  return { params, set, pending, query: params.toString() };
}
