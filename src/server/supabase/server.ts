import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { publicEnv } from "@/lib/env";

export const authCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
};

/**
 * Cliente Supabase do usuário logado (servidor). Usa a chave pública + JWT do
 * usuário: TODAS as consultas passam pelo RLS. Os cookies de sessão são httpOnly
 * porque o navegador nunca fala diretamente com o Supabase.
 */
export async function createSupabaseServerClient() {
  const cookieStore = await cookies();
  return createServerClient(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey, {
    cookieOptions: authCookieOptions,
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (toSet) => {
        try {
          for (const { name, value, options } of toSet) {
            cookieStore.set(name, value, { ...options, ...authCookieOptions });
          }
        } catch {
          // chamado a partir de Server Component: o proxy renova a sessão
        }
      },
    },
  });
}
