"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { profileSchema, supportGrantSchema } from "@/lib/validation/auth";
import { getSession } from "@/server/auth/session";
import { createSupabaseServerClient } from "@/server/supabase/server";
import { friendlyError } from "@/server/supabase/errors";
import type { ActionResult } from "@/lib/action-result";
import { zodFieldErrors, clientAction } from "./_helpers";

/** Atualiza nome, telefone e fuso do próprio perfil (cliente ou administrador). */
export async function updateProfileAction(input: unknown): Promise<ActionResult> {
  const session = await getSession();
  if (!session || session.profile.status !== "active") return { ok: false, error: "Sessão expirada. Entre novamente." };
  const parsed = profileSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Verifique os campos destacados.", fieldErrors: zodFieldErrors(parsed.error.issues) };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("profiles").update(parsed.data).eq("id", session.userId);
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/", "layout");
  return { ok: true, message: "Perfil atualizado" };
}

/** O cliente autoriza leitura temporária dos seus dados pelo suporte (limitada e registrada). */
export async function createSupportGrantAction(input: unknown) {
  return clientAction(supportGrantSchema, input, async (d, { supabase, session }) => {
    const { count } = await supabase
      .from("support_access_grants")
      .select("id", { count: "exact", head: true })
      .eq("client_id", session.userId)
      .is("revoked_at", null)
      .gt("expires_at", new Date().toISOString());
    if ((count ?? 0) > 0) return { error: { code: "P0001", message: "Já existe uma autorização ativa. Revogue-a antes de criar outra." } };
    const expires = new Date(Date.now() + d.hours * 3600_000).toISOString();
    return { error: (await supabase.from("support_access_grants").insert({ reason: d.reason, expires_at: expires })).error };
  }, "Acesso de suporte autorizado");
}

export async function revokeSupportGrantAction(id: string) {
  return clientAction(z.object({ id: z.uuid() }), { id }, async (d, { supabase }) => {
    const { error, count } = await supabase
      .from("support_access_grants")
      .update({ revoked_at: new Date().toISOString() }, { count: "exact" })
      .eq("id", d.id)
      .is("revoked_at", null);
    if (!error && count === 0) return { error: { code: "P0001", message: "Autorização não encontrada ou já revogada." } };
    return { error };
  }, "Acesso de suporte revogado");
}
