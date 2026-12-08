import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SetPasswordForm } from "@/features/auth/set-password-form";
import { getSession } from "@/server/auth/session";

export const metadata: Metadata = { title: "Trocar senha" };

export default async function ForcePasswordChangePage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!session.profile.must_change_password) redirect("/");
  return (
    <>
      <h1 className="text-lg font-semibold">Crie uma nova senha</h1>
      <p className="mb-6 mt-1 text-sm text-muted">
        Por segurança, substitua a senha temporária recebida antes de continuar.
      </p>
      <SetPasswordForm hasSession />
    </>
  );
}
