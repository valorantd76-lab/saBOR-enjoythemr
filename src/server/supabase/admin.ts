import "server-only";
import { createClient } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env";

/**
 * Cliente com SERVICE_ROLE (ignora RLS). Uso restrito ao servidor, somente para:
 *  - API administrativa de autenticação (criar/convidar/banir/excluir usuários);
 *  - controle de tentativas de login.
 * Nunca importe em componentes de cliente. A chave nunca é exposta ao navegador.
 */
export function createSupabaseAdminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY não configurada no servidor");
  return createClient(publicEnv.supabaseUrl, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
