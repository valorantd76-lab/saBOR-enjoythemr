import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/misc";
import { Card, CardBody } from "@/components/ui/card";
import { requireSuperAdmin } from "@/server/auth/session";
import { listPlans } from "@/server/queries/admin";
import { getPlatformSettings } from "@/server/queries/platform";
import { SettingsForm } from "@/features/admin/settings-form";

export const metadata: Metadata = { title: "Configurações" };

export default async function SettingsPage() {
  await requireSuperAdmin();
  const [settings, plans] = await Promise.all([getPlatformSettings(), listPlans()]);
  return (
    <>
      <PageHeader title="Configurações da plataforma" description="Identidade visual, contatos e regras gerais." />
      <Card className="max-w-3xl"><CardBody><SettingsForm settings={settings} plans={plans.map((p) => ({ id: p.id, name: p.name, is_active: p.is_active }))} /></CardBody></Card>
    </>
  );
}
