"use client";

import { useState } from "react";
import { ChevronDown, FileClock, Search } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/misc";
import { Table, THead, Th, Tr, Td } from "@/components/ui/table";
import { AUDIT_ACTION_LABELS } from "@/lib/labels";
import { formatDateTime } from "@/lib/dates";
import type { AuditFilters } from "@/server/queries/admin";
import type { AuditLog } from "@/types/database";
import { Pagination } from "../shared/pagination";
import { useUrlState } from "../shared/url-state";

export function AuditView({ rows, total, filters }: { rows: AuditLog[]; total: number; filters: AuditFilters }) {
  const { set, params } = useUrlState();
  const [q, setQ] = useState(filters.q ?? "");
  const [open, setOpen] = useState<number | null>(null);
  return (
    <>
      <div className="mb-4 flex flex-col gap-2 lg:flex-row lg:items-center">
        <form className="relative flex-1" role="search" onSubmit={(e) => { e.preventDefault(); set({ q }); }}>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} onBlur={() => q !== (filters.q ?? "") && set({ q })} placeholder="Buscar por autor ou alvo" className="pl-9" aria-label="Buscar na auditoria" />
        </form>
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <Select aria-label="Ação" value={params.get("acao") ?? ""} onChange={(e) => set({ acao: e.target.value })} className="col-span-2 sm:w-56">
            <option value="">Todas as ações</option>
            {Object.entries(AUDIT_ACTION_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </Select>
          <input type="date" aria-label="De" className="h-10 rounded-lg border border-border bg-surface px-3 text-sm sm:h-9" value={params.get("de") ?? ""} onChange={(e) => set({ de: e.target.value })} />
          <input type="date" aria-label="Até" className="h-10 rounded-lg border border-border bg-surface px-3 text-sm sm:h-9" value={params.get("ate") ?? ""} onChange={(e) => set({ ate: e.target.value })} />
        </div>
      </div>
      <Card>
        {rows.length === 0 ? (
          <EmptyState icon={<FileClock className="h-5 w-5" />} title="Nenhum registro" description="Nenhuma ação administrativa corresponde aos filtros." />
        ) : (
          <>
            <Table data-testid="audit-table">
              <THead><tr><Th>Data/hora</Th><Th>Ação</Th><Th>Autor</Th><Th>Alvo</Th><Th>IP</Th><Th className="w-10"><span className="sr-only">Detalhes</span></Th></tr></THead>
              <tbody>
                {rows.map((r) => (
                  <Tr key={r.id}>
                    <Td label="Data/hora" className="tabular whitespace-nowrap">{formatDateTime(r.created_at)}</Td>
                    <Td label="Ação">
                      <span className="font-medium">{AUDIT_ACTION_LABELS[r.action] ?? r.action}</span>
                      {open === r.id && (
                        <pre className="mt-2 max-w-full overflow-x-auto whitespace-pre-wrap break-all rounded-md bg-surface-2 p-2 text-xs">{JSON.stringify(r.details, null, 2)}</pre>
                      )}
                    </Td>
                    <Td label="Autor">{r.actor_email ?? "sistema"}</Td>
                    <Td label="Alvo">{r.target_label ?? "—"}</Td>
                    <Td label="IP" className="tabular">{r.ip ?? "—"}</Td>
                    <Td className="text-right">
                      <button className="rounded-md p-1.5 text-muted hover:bg-surface-2" aria-label="Ver detalhes" aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)}>
                        <ChevronDown className={`h-4 w-4 transition-transform ${open === r.id ? "rotate-180" : ""}`} />
                      </button>
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
            <Pagination page={filters.page} pageSize={filters.pageSize} total={total} />
          </>
        )}
      </Card>
    </>
  );
}
