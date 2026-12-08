import type { Metadata } from "next";
import { LoginForm } from "@/features/auth/login-form";

export const metadata: Metadata = { title: "Entrar" };

const NOTICES: Record<string, string> = {
  suspenso: "Sua conta está suspensa. Entre em contato com o suporte.",
  link: "O link é inválido ou expirou. Solicite um novo.",
  sessao: "Sua sessão expirou. Entre novamente.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  return (
    <>
      <h1 className="text-lg font-semibold">Entrar na sua conta</h1>
      <p className="mb-6 mt-1 text-sm text-muted">Acesse com o e-mail e a senha fornecidos.</p>
      <LoginForm next={sp.next} notice={sp.erro ? NOTICES[sp.erro] : undefined} />
    </>
  );
}
