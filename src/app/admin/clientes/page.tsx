import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/misc";
import { requireSuperAdmin } from "@/server/auth/session";
import { listClients, listPlans, parseClientFilters } from "@/server/queries/admin";
import { getPlatformSettings } from "@/server/queries/platform";
import { todayISO } from "@/lib/dates";
import { ClientsView } from "@/features/admin/clients-view";

export const metadata: Metadata = { title: "Gerenciar clientes" };

export default async function ClientsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const session = await requireSuperAdmin();
  const today = todayISO(session.profile.timezone);
  const filters = parseClientFilters(await searchParams);
  const [{ rows, total }, plans, settings] = await Promise.all([listClients(filters, today), listPlans(), getPlatformSettings()]);
  return (
    <>
      <PageHeader title="Gerenciar clientes" description="Cadastro, acesso, planos e status das contas de clientes." />
      <ClientsView
        rows={rows}
        total={total}
        filters={filters}
        plans={plans.map((p) => ({ id: p.id, name: p.name, is_active: p.is_active }))}
        defaultPlanId={settings.default_plan_id}
        today={today}
      />
    </>
  );
}
