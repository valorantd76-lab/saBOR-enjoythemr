import "server-only";
import { createSupabaseAdminClient } from "@/server/supabase/admin";

export const LOGIN_MAX_FAILURES_PER_EMAIL = 5;
export const LOGIN_MAX_FAILURES_PER_IP = 20;
export const LOGIN_WINDOW_MINUTES = 15;

/** Verifica se o e-mail/IP excedeu as tentativas falhas na janela. */
export async function isLoginBlocked(email: string, ip: string | null): Promise<boolean> {
  const admin = createSupabaseAdminClient();
  const since = new Date(Date.now() - LOGIN_WINDOW_MINUTES * 60_000).toISOString();
  const byEmail = await admin
    .from("login_attempts")
    .select("id", { count: "exact", head: true })
    .eq("email", email.toLowerCase())
    .eq("success", false)
    .gte("created_at", since);
  if ((byEmail.count ?? 0) >= LOGIN_MAX_FAILURES_PER_EMAIL) return true;
  if (ip) {
    const byIp = await admin
      .from("login_attempts")
      .select("id", { count: "exact", head: true })
      .eq("ip", ip)
      .eq("success", false)
      .gte("created_at", since);
    if ((byIp.count ?? 0) >= LOGIN_MAX_FAILURES_PER_IP) return true;
  }
  return false;
}

export async function recordLoginAttempt(email: string, ip: string | null, success: boolean) {
  const admin = createSupabaseAdminClient();
  await admin.from("login_attempts").insert({ email: email.toLowerCase(), ip, success });
  if (success) {
    // limpa falhas antigas do e-mail após sucesso
    await admin.from("login_attempts").delete().eq("email", email.toLowerCase()).eq("success", false);
  }
}
