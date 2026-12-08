import "server-only";
import { createSupabaseServerClient } from "@/server/supabase/server";
import { getRequestInfo } from "@/server/auth/request-info";
import type { SessionContext } from "@/server/auth/session";

/**
 * Registra uma ação administrativa. A inserção usa a sessão do próprio admin:
 * a política RLS exige is_super_admin() e actor_id = auth.uid().
 */
export async function audit(
  actor: SessionContext,
  action: string,
  target: { type?: string; id?: string; label?: string } = {},
  details: Record<string, unknown> = {},
) {
  const supabase = await createSupabaseServerClient();
  const { ip, userAgent } = await getRequestInfo();
  const { error } = await supabase.from("audit_logs").insert({
    actor_id: actor.userId,
    actor_email: actor.email,
    action,
    target_type: target.type ?? null,
    target_id: target.id ?? null,
    target_label: target.label ?? null,
    details,
    ip,
    user_agent: userAgent,
  });
  if (error) console.error("[audit] falha ao registrar", action, error.message);
}
