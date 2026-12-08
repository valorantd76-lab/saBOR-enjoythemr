import type { Metadata } from "next";
import { SetPasswordForm } from "@/features/auth/set-password-form";
import { getSession } from "@/server/auth/session";

export const metadata: Metadata = { title: "Definir senha" };

export default async function SetPasswordPage() {
  const session = await getSession();
  return (
    <>
      <h1 className="text-lg font-semibold">Defina sua senha</h1>
      <p className="mb-6 mt-1 text-sm text-muted">
        {session ? `Conta: ${session.email}` : "Validando o seu link de acesso…"}
      </p>
      <SetPasswordForm hasSession={!!session} />
    </>
  );
}
