"use server";

import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/server/supabase/server";
import { getRequestInfo } from "@/server/auth/request-info";
import { isLoginBlocked, recordLoginAttempt, LOGIN_WINDOW_MINUTES } from "@/server/auth/rate-limit";
import { getSession } from "@/server/auth/session";
import { publicEnv } from "@/lib/env";
import type { ActionResult } from "@/lib/action-result";
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  setPasswordSchema,
} from "@/lib/validation/auth";
import { createSupabaseAdminClient } from "@/server/supabase/admin";

function fieldErrors(issues: { path: PropertyKey[]; message: string }[]) {
  const out: Record<string, string> = {};
  for (const i of issues) out[String(i.path[0] ?? "form")] ??= i.message;
  return out;
}

function safeNext(next: unknown, fallback: string) {
  return typeof next === "string" && next.startsWith("/") && !next.startsWith("//") ? next : fallback;
}

export async function signInAction(input: unknown, next?: string): Promise<ActionResult<{ redirectTo: string }>> {
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Verifique os campos", fieldErrors: fieldErrors(parsed.error.issues) };
  const { email, password } = parsed.data;
  const { ip } = await getRequestInfo();

  if (await isLoginBlocked(email, ip)) {
    return {
      ok: false,
      error: `Muitas tentativas de login. Aguarde ${LOGIN_WINDOW_MINUTES} minutos e tente novamente.`,
    };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    await recordLoginAttempt(email, ip, false);
    if (error && /banned/i.test(error.message)) {
      return { ok: false, error: "Sua conta está suspensa. Entre em contato com o suporte." };
    }
    if (error && /not confirmed/i.test(error.message)) {
      return { ok: false, error: "Confirme seu acesso pelo link enviado por e-mail." };
    }
    // mensagem genérica: não revela se o e-mail existe
    return { ok: false, error: "E-mail ou senha inválidos." };
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role,status,must_change_password")
    .eq("id", data.user.id)
    .single();

  if (profileError || !profile) {
    console.error("[login] perfil indisponível", profileError?.code, profileError?.message);
    await supabase.auth.signOut();
    return { ok: false, error: "Não foi possível entrar agora. Tente novamente em instantes." };
  }
  if (profile.status !== "active") {
    await supabase.auth.signOut();
    await recordLoginAttempt(email, ip, false);
    return { ok: false, error: "Sua conta está suspensa. Entre em contato com o suporte." };
  }
  await recordLoginAttempt(email, ip, true);

  if (profile.must_change_password) return { ok: true, data: { redirectTo: "/trocar-senha" } };
  if (profile.role === "super_admin") return { ok: true, data: { redirectTo: safeNext(next, "/admin").startsWith("/admin") ? safeNext(next, "/admin") : "/admin" } };
  const target = safeNext(next, "/app");
  return { ok: true, data: { redirectTo: target.startsWith("/app") ? target : "/app" } };
}

export async function signOutAction() {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function requestPasswordResetAction(input: unknown): Promise<ActionResult> {
  const parsed = forgotPasswordSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Informe um e-mail válido", fieldErrors: fieldErrors(parsed.error.issues) };
  const { ip } = await getRequestInfo();
  if (await isLoginBlocked(parsed.data.email, ip)) {
    return { ok: false, error: `Muitas tentativas. Aguarde ${LOGIN_WINDOW_MINUTES} minutos.` };
  }
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${publicEnv.siteUrl}/auth/callback?next=/definir-senha`,
  });
  if (error && !/rate limit/i.test(error.message)) console.error("[reset]", error.message);
  // conta a solicitação como tentativa para limitar abuso de envio de e-mails
  await createSupabaseAdminClient()
    .from("login_attempts")
    .insert({ email: parsed.data.email, ip, success: false });
  // resposta idêntica exista ou não o e-mail (evita enumeração de usuários)
  return {
    ok: true,
    message: "Se o e-mail estiver cadastrado, você receberá um link para redefinir a senha.",
  };
}

/** Define nova senha para quem chegou por convite, recuperação ou senha temporária. */
export async function setNewPasswordAction(input: unknown): Promise<ActionResult<{ redirectTo: string }>> {
  const parsed = setPasswordSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Verifique os campos", fieldErrors: fieldErrors(parsed.error.issues) };
  const session = await getSession();
  if (!session) return { ok: false, error: "Link expirado ou sessão inválida. Solicite um novo link." };
  if (session.profile.status !== "active") return { ok: false, error: "Conta suspensa." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    if (/different from the old/i.test(error.message)) {
      return { ok: false, error: "A nova senha deve ser diferente da anterior.", fieldErrors: { password: "Use uma senha diferente" } };
    }
    if (/weak|pwned/i.test(error.message)) return { ok: false, error: "Senha fraca. Escolha uma senha mais forte." };
    return { ok: false, error: "Não foi possível definir a senha. Tente novamente." };
  }
  if (session.profile.must_change_password) {
    await supabase.from("profiles").update({ must_change_password: false }).eq("id", session.userId);
  }
  return { ok: true, message: "Senha definida com sucesso.", data: { redirectTo: session.profile.role === "super_admin" ? "/admin" : "/app" } };
}

/** Troca de senha de usuário logado (exige a senha atual). */
export async function changePasswordAction(input: unknown): Promise<ActionResult> {
  const parsed = changePasswordSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Verifique os campos", fieldErrors: fieldErrors(parsed.error.issues) };
  const session = await getSession();
  if (!session) return { ok: false, error: "Sessão expirada." };
  const { ip } = await getRequestInfo();
  if (await isLoginBlocked(session.email, ip)) {
    return { ok: false, error: `Muitas tentativas. Aguarde ${LOGIN_WINDOW_MINUTES} minutos.` };
  }
  const supabase = await createSupabaseServerClient();
  const reauth = await supabase.auth.signInWithPassword({ email: session.email, password: parsed.data.current });
  if (reauth.error) {
    await recordLoginAttempt(session.email, ip, false);
    return { ok: false, error: "Senha atual incorreta.", fieldErrors: { current: "Senha atual incorreta" } };
  }
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { ok: false, error: "Não foi possível alterar a senha." };
  return { ok: true, message: "Senha alterada com sucesso." };
}

/**
 * Alternativa para links de convite no formato padrão do Supabase (tokens no
 * fragmento da URL). Os tokens são validados no servidor de autenticação antes
 * de criar a sessão.
 */
export async function establishSessionAction(accessToken: string, refreshToken: string): Promise<ActionResult> {
  if (typeof accessToken !== "string" || typeof refreshToken !== "string" || accessToken.length > 4096 || refreshToken.length > 512) {
    return { ok: false, error: "Link inválido." };
  }
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
  if (error) return { ok: false, error: "Link inválido ou expirado." };
  const { error: userErr } = await supabase.auth.getUser();
  if (userErr) return { ok: false, error: "Link inválido ou expirado." };
  return { ok: true };
}
