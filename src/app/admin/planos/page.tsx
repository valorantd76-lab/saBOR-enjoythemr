import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/misc";
import { requireSuperAdmin } from "@/server/auth/session";
import { createSupabaseServerClient } from "@/server/supabase/server";
import { listPlans } from "@/server/queries/admin";
import { getPlatformSettings } from "@/server/queries/platform";
import { PlansView } from "@/features/admin/plans-view";

export const metadata: Metadata = { title: "Planos" };

export default async function PlansPage() {
  await requireSuperAdmin();
  const supabase = await createSupabaseServerClient();
  const [plans, settings, subs] = await Promise.all([listPlans(), getPlatformSettings(), supabase.from("subscriptions").select("plan_id")]);
  const counts: Record<string, number> = {};
  for (const s of subs.data ?? []) counts[s.plan_id] = (counts[s.plan_id] ?? 0) + 1;
  return (
    <>
      <PageHeader title="Planos" description="Preços e limites aplicados pelo banco de dados a cada cliente. Pagamentos serão integrados a um gateway futuramente." />
      <PlansView plans={plans} counts={counts} defaultPlanId={settings.default_plan_id} />
    </>
  );
}
