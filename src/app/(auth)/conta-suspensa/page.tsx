import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getSession, getSubscriptionStatus } from "@/server/auth/session";
import { signOutAction } from "@/server/actions/auth";

export const metadata: Metadata = { title: "Acesso suspenso" };

export default async function SuspendedPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const subStatus = session.profile.role === "client" ? await getSubscriptionStatus(session.userId) : null;
  if (session.profile.status === "active" && subStatus !== "suspended") redirect("/");
  const byAccount = session.profile.status !== "active";
  return (
    <>
      <h1 className="text-lg font-semibold">Acesso suspenso</h1>
      <p className="mb-6 mt-1 text-sm text-muted">
        {byAccount
          ? "Sua conta está suspensa. Entre em contato com o suporte para mais informações."
          : "Sua assinatura está suspensa. Entre em contato com o suporte para regularizar o acesso."}
        {byAccount && session.profile.suspended_reason ? ` Motivo: ${session.profile.suspended_reason}` : ""}
      </p>
      <p className="mb-6 text-sm text-muted">Seus dados continuam guardados com segurança.</p>
      <form action={signOutAction}>
        <Button type="submit" variant="outline" className="w-full">Sair</Button>
      </form>
    </>
  );
}
