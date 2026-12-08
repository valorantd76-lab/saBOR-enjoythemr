import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/server/supabase/server";

/**
 * Retorno dos links de e-mail com os templates padrão do Supabase:
 *  - fluxo PKCE: ?code=... → troca pelo token de sessão aqui no servidor;
 *  - fluxo implícito (convites/redefinições disparados pelo admin): os tokens
 *    vêm no fragmento (#access_token=...), que o navegador preserva no
 *    redirecionamento; a página /definir-senha os valida no servidor.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const nextParam = searchParams.get("next") ?? "/";
  const next = nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/";
  if (code) {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, origin));
  }
  if (!code && !searchParams.get("error") && next === "/definir-senha") {
    return NextResponse.redirect(new URL(next, origin));
  }
  return NextResponse.redirect(new URL("/login?erro=link", origin));
}
