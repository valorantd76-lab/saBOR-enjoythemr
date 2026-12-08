import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/server/supabase/server";
import type { Profile } from "@/types/database";

export interface SessionContext {
  userId: string;
  email: string;
  profile: Profile;
}

/** Usuário autenticado (validado no servidor de autenticação) + perfil. Cacheado por requisição. */
export const getSession = cache(async (): Promise<SessionContext | null> => {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  const { data: profile } = await supabase.from("profiles").select("*").eq("id", data.user.id).single();
  if (!profile) return null;
  return { userId: data.user.id, email: data.user.email ?? profile.email, profile: profile as Profile };
});

function ensureUsable(session: SessionContext | null): SessionContext {
  if (!session) redirect("/login");
  if (session.profile.status !== "active") redirect("/login?erro=suspenso");
  return session;
}

/** Área do cliente: exige papel cliente ativo. */
export async function requireClient(opts: { allowPasswordChange?: boolean } = {}): Promise<SessionContext> {
  const session = ensureUsable(await getSession());
  if (session.profile.role === "super_admin") redirect("/admin");
  if (session.profile.must_change_password && !opts.allowPasswordChange) redirect("/trocar-senha");
  return session;
}

/** Painel administrativo: exige SUPER ADMIN. Clientes são enviados ao próprio ambiente. */
export async function requireSuperAdmin(): Promise<SessionContext> {
  const session = ensureUsable(await getSession());
  if (session.profile.role !== "super_admin") redirect("/app");
  return session;
}

/** Para Server Actions: retorna erro em vez de redirecionar. */
export async function actionClient(): Promise<SessionContext | null> {
  const s = await getSession();
  if (!s || s.profile.status !== "active" || s.profile.role !== "client") return null;
  return s;
}

export async function actionSuperAdmin(): Promise<SessionContext | null> {
  const s = await getSession();
  if (!s || s.profile.status !== "active" || s.profile.role !== "super_admin") return null;
  return s;
}
