import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/misc";
import { requireSuperAdmin } from "@/server/auth/session";
import { listAuditLogs, parseAuditFilters } from "@/server/queries/admin";
import { AuditView } from "@/features/admin/audit-view";

export const metadata: Metadata = { title: "Auditoria" };

export default async function AuditPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireSuperAdmin();
  const filters = parseAuditFilters(await searchParams);
  const { rows, total } = await listAuditLogs(filters);
  return (
    <>
      <PageHeader title="Auditoria" description="Registro imutável das ações administrativas, com data, hora, autor e IP." />
      <AuditView rows={rows} total={total} filters={filters} />
    </>
  );
}
