import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/misc";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { requireSuperAdmin } from "@/server/auth/session";
import { formatDateTime } from "@/lib/dates";
import { ProfileForm } from "@/features/profile/profile-form";
import { ChangePasswordForm } from "@/features/profile/change-password-form";

export const metadata: Metadata = { title: "Meu perfil" };

export default async function AdminProfilePage() {
  const session = await requireSuperAdmin();
  return (
    <>
      <PageHeader title="Meu perfil" description="Conta de administrador da plataforma." />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Dados pessoais" description={session.profile.last_sign_in_at ? `Último acesso ${formatDateTime(session.profile.last_sign_in_at)}` : undefined} />
          <CardBody><ProfileForm email={session.email} initial={session.profile} /></CardBody>
        </Card>
        <Card>
          <CardHeader title="Alterar senha" description="Use uma senha longa e exclusiva para a conta administrativa." />
          <CardBody><ChangePasswordForm /></CardBody>
        </Card>
      </div>
    </>
  );
}
