import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/server/supabase/server";
import { actionClient } from "@/server/auth/session";

/** Download de anexo: confere a posse via RLS e devolve o arquivo. */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return NextResponse.json({ error: "Inválido" }, { status: 400 });
  if (!(await actionClient())) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  const supabase = await createSupabaseServerClient();
  const { data: att } = await supabase.from("transaction_attachments").select("*").eq("id", id).single();
  if (!att) return NextResponse.json({ error: "Não encontrado" }, { status: 404 });
  const { data: file, error } = await supabase.storage.from("attachments").download(att.storage_path);
  if (error || !file) return NextResponse.json({ error: "Arquivo indisponível" }, { status: 404 });
  return new NextResponse(file, {
    headers: {
      "Content-Type": att.mime_type,
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(att.file_name)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
