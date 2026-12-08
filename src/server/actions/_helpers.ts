import "server-only";
import { revalidatePath } from "next/cache";
import type { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/server/supabase/server";
import { actionClient, actionSuperAdmin, type SessionContext } from "@/server/auth/session";
import { friendlyError } from "@/server/supabase/errors";
import type { ActionResult } from "@/lib/action-result";

export function zodFieldErrors(issues: { path: PropertyKey[]; message: string }[]) {
  const out: Record<string, string> = {};
  for (const i of issues) out[String(i.path[0] ?? "form")] ??= i.message;
  return out;
}

type Handler<S extends z.ZodType, R> = (
  data: z.output<S>,
  ctx: { supabase: SupabaseClient; session: SessionContext },
) => Promise<{ error?: unknown; data?: R; message?: string } | void>;

async function execute<S extends z.ZodType, R>(
  session: SessionContext | null,
  schema: S,
  input: unknown,
  handler: Handler<S, R>,
  revalidate: string,
  successMessage: string,
): Promise<ActionResult<R>> {
  if (!session) return { ok: false, error: "Sessão expirada ou sem permissão. Entre novamente." };
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Verifique os campos destacados.", fieldErrors: zodFieldErrors(parsed.error.issues) };
  }
  const supabase = await createSupabaseServerClient();
  try {
    const res = (await handler(parsed.data, { supabase, session })) ?? {};
    if (res.error) return { ok: false, error: friendlyError(res.error) };
    revalidatePath(revalidate, "layout");
    return { ok: true, data: res.data, message: res.message ?? successMessage };
  } catch (err) {
    return { ok: false, error: friendlyError(err) };
  }
}

/** Ação de cliente: valida a sessão (papel cliente ativo), o input (Zod) e executa com o RLS do usuário. */
export async function clientAction<S extends z.ZodType, R = undefined>(
  schema: S,
  input: unknown,
  handler: Handler<S, R>,
  successMessage = "Salvo com sucesso",
) {
  return execute(await actionClient(), schema, input, handler, "/app", successMessage);
}

/** Ação administrativa: exige SUPER ADMIN ativo. */
export async function adminAction<S extends z.ZodType, R = undefined>(
  schema: S,
  input: unknown,
  handler: Handler<S, R>,
  successMessage = "Salvo com sucesso",
) {
  return execute(await actionSuperAdmin(), schema, input, handler, "/admin", successMessage);
}
