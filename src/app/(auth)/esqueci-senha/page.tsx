import type { Metadata } from "next";
import { ForgotForm } from "@/features/auth/forgot-form";

export const metadata: Metadata = { title: "Recuperar senha" };

export default function ForgotPage() {
  return (
    <>
      <h1 className="text-lg font-semibold">Recuperar senha</h1>
      <p className="mb-6 mt-1 text-sm text-muted">Enviaremos um link seguro para você definir uma nova senha.</p>
      <ForgotForm />
    </>
  );
}
