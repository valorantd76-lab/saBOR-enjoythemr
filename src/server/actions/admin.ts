"use server";

import { randomInt } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { createClientSchema, planSchema, settingsSchema, subscriptionSchema, updateClientSchema } from "@/lib/validation/admin";
import { publicEnv } from "@/lib/env";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { audit } from "@/server/audit";
import { adminAction } from "./_helpers";

/*
 * Ações do SUPER ADMIN. Toda ação:
 *  1) exige sessão de super admin ativo (adminAction);
 *  2) valida a entrada com Zod;
 *  3) usa a sessão do admin (RLS) para tabelas da plataforma e o SERVICE_ROLE
 *     somente para a API administrativa de autenticação (criar, banir, excluir);
 *  4) registra auditoria com autor, data/hora, IP e alvo.
 */

const P = (message: string) => ({ code: "P0001", message });

/** Senha temporária forte (nunca armazenada; exibida uma única vez ao admin). */
function generateTempPassword() {
  const sets = ["ABCDEFGHJKLMNPQRSTUVWXYZ", "abcdefghijkmnopqrstuvwxyz", "23456789", "!@#$%*-_"];
  const all = sets.join("");
  const chars = sets.map((s) => s[randomInt(s.length)]);
  while (chars.length < 16) chars.push(all[randomInt(all.length)]);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

const idSchema = z.object({ id: z.uuid() });

async function loadClient(supabase: Parameters<Parameters<typeof adminAction>[2]>[1]["supabase"], id: string) {
  const { data } = await supabase.from("profiles").select("id, email, full_name, status, role").eq("id", id).maybeSingle();
  return data && data.role === "client" ? (data as { id: string; email: string; full_name: string; status: string; role: string }) : null;
}

// ---------------------------------------------------------------------------
// Clientes
// ---------------------------------------------------------------------------
export async function createClientAction(input: unknown) {
  return adminAction(createClientSchema, input, async (d, { supabase, session }) => {
    const admin = createSupabaseAdminClient();
    const email = d.email.toLowerCase();
    const { data: existing } = await supabase.from("profiles").select("id").ilike("email", email).maybeSingle();
    if (existing) return { error: P("Já existe um usuário com este e-mail.") };

    let userId: string;
    let tempPassword: string | undefined;
    if (d.method === "invite") {
      const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
        data: { full_name: d.full_name },
        redirectTo: `${publicEnv.siteUrl}/auth/callback?next=/definir-senha`,
      });
      if (error || !data.user) return { error: P(`Não foi possível enviar o convite: ${error?.message ?? "erro desconhecido"}`) };
      userId = data.user.id;
      if (d.plan_id) {
        const { error: subErr } = await supabase.from("subscriptions").update({ plan_id: d.plan_id }).eq("user_id", userId);
        if (subErr) return { error: subErr };
      }
    } else {
      tempPassword = generateTempPassword();
      const { data, error } = await admin.auth.admin.createUser({
        email,
        password: tempPassword,
        email_confirm: true,
        user_metadata: { full_name: d.full_name },
        app_metadata: { must_change_password: true, ...(d.plan_id ? { plan_id: d.plan_id } : {}) },
      });
      if (error || !data.user) return { error: P(`Não foi possível criar o usuário: ${error?.message ?? "erro desconhecido"}`) };
      userId = data.user.id;
      // aplica explicitamente (o app_metadata é gravado pelo GoTrue após a inserção)
      const { error: flagErr } = await supabase.from("profiles").update({ must_change_password: true }).eq("id", userId);
      if (flagErr) return { error: flagErr };
      if (d.plan_id) {
        const { error: subErr } = await supabase.from("subscriptions").update({ plan_id: d.plan_id }).eq("user_id", userId);
        if (subErr) return { error: subErr };
      }
    }
    await audit(session, d.method === "invite" ? "client.invited" : "client.created", { type: "profile", id: userId, label: email }, {
      method: d.method,
      plan_id: d.plan_id,
    });
    return {
      data: { id: userId, tempPassword },
      message: d.method === "invite" ? "Convite enviado por e-mail" : "Cliente criado com senha temporária",
    };
  });
}

export async function updateClientAction(input: unknown) {
  return adminAction(updateClientSchema, input, async (d, { supabase, session }) => {
    const before = await loadClient(supabase, d.id);
    if (!before) return { error: P("Cliente não encontrado.") };
    const { error } = await supabase.from("profiles").update({ full_name: d.full_name, phone: d.phone }).eq("id", d.id);
    if (error) return { error };
    await createSupabaseAdminClient().auth.admin.updateUserById(d.id, { user_metadata: { full_name: d.full_name } });
    await audit(session, "client.updated", { type: "profile", id: d.id, label: before.email }, { full_name: d.full_name, phone: d.phone });
  }, "Cadastro atualizado");
}

export async function resetClientPasswordAction(input: unknown) {
  return adminAction(idSchema.extend({ mode: z.enum(["email", "temp"]) }), input, async (d, { supabase, session }) => {
    const client = await loadClient(supabase, d.id);
    if (!client) return { error: P("Cliente não encontrado.") };
    if (d.mode === "email") {
      // cliente anônimo isolado: não usa nem altera a sessão do administrador
      const anon = createClient(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey, { auth: { persistSession: false, autoRefreshToken: false } });
      const { error } = await anon.auth.resetPasswordForEmail(client.email, { redirectTo: `${publicEnv.siteUrl}/auth/callback?next=/definir-senha` });
      if (error) return { error: P(`Falha ao enviar o e-mail: ${error.message}`) };
      await audit(session, "client.password_reset_email", { type: "profile", id: d.id, label: client.email });
      return { message: `Link de redefinição enviado para ${client.email}` };
    }
    const tempPassword = generateTempPassword();
    const admin = createSupabaseAdminClient();
    const { error } = await admin.auth.admin.updateUserById(d.id, { password: tempPassword, app_metadata: { must_change_password: true } });
    if (error) return { error: P(`Falha ao definir a senha: ${error.message}`) };
    const { error: flagErr } = await supabase.from("profiles").update({ must_change_password: true }).eq("id", d.id);
    if (flagErr) return { error: flagErr };
    await audit(session, "client.password_temp", { type: "profile", id: d.id, label: client.email });
    return { data: { tempPassword }, message: "Senha temporária gerada" };
  });
}

export async function setClientStatusAction(input: unknown) {
  return adminAction(
    idSchema.extend({ suspend: z.boolean(), reason: z.string().trim().max(300).optional() }),
    input,
    async (d, { supabase, session }) => {
      const client = await loadClient(supabase, d.id);
      if (!client) return { error: P("Cliente não encontrado.") };
      const { error } = await supabase
        .from("profiles")
        .update(d.suspend
          ? { status: "suspended", suspended_at: new Date().toISOString(), suspended_reason: d.reason || null }
          : { status: "active", suspended_at: null, suspended_reason: null })
        .eq("id", d.id);
      if (error) return { error };
      // bloqueia novos logins e renovação de sessão no servidor de autenticação
      const { error: banErr } = await createSupabaseAdminClient().auth.admin.updateUserById(d.id, { ban_duration: d.suspend ? "876000h" : "none" });
      if (banErr) console.error("[admin] ban", banErr.message);
      await audit(session, d.suspend ? "client.suspended" : "client.reactivated", { type: "profile", id: d.id, label: client.email }, d.suspend ? { reason: d.reason ?? null } : {});
      return { message: d.suspend ? "Cliente suspenso" : "Cliente reativado" };
    },
  );
}

export async function deleteClientAction(input: unknown) {
  return adminAction(idSchema.extend({ confirm: z.string().trim() }), input, async (d, { supabase, session }) => {
    const client = await loadClient(supabase, d.id);
    if (!client) return { error: P("Cliente não encontrado.") };
    if (d.confirm.toLowerCase() !== client.email.toLowerCase()) return { error: P("Confirmação não confere com o e-mail do cliente.") };
    const admin = createSupabaseAdminClient();
    // remove anexos do armazenamento antes (os registros caem em cascata com o usuário)
    const { data: files } = await admin.storage.from("attachments").list(d.id, { limit: 1000 });
    if (files?.length) {
      const paths: string[] = [];
      for (const f of files) {
        const { data: inner } = await admin.storage.from("attachments").list(`${d.id}/${f.name}`, { limit: 1000 });
        if (inner?.length) paths.push(...inner.map((i) => `${d.id}/${f.name}/${i.name}`));
        else paths.push(`${d.id}/${f.name}`);
      }
      await admin.storage.from("attachments").remove(paths);
    }
    const { error } = await admin.auth.admin.deleteUser(d.id);
    if (error) return { error: P(`Não foi possível excluir: ${error.message}`) };
    await audit(session, "client.deleted", { type: "profile", id: d.id, label: client.email }, { full_name: client.full_name });
    return { message: "Cliente excluído definitivamente" };
  });
}

// ---------------------------------------------------------------------------
// Assinaturas
// ---------------------------------------------------------------------------
export async function updateSubscriptionAction(input: unknown) {
  return adminAction(subscriptionSchema, input, async (d, { supabase, session }) => {
    const client = await loadClient(supabase, d.user_id);
    if (!client) return { error: P("Cliente não encontrado.") };
    const { data: before } = await supabase.from("subscriptions").select("plan_id, status, current_period_end").eq("user_id", d.user_id).maybeSingle();
    const row = {
      user_id: d.user_id,
      plan_id: d.plan_id,
      status: d.status,
      current_period_end: d.current_period_end,
      notes: d.notes,
      cancelled_at: d.status === "cancelled" ? new Date().toISOString() : null,
    };
    const { error } = await supabase.from("subscriptions").upsert(row, { onConflict: "user_id" });
    if (error) return { error };
    const action =
      d.status === "cancelled" && before?.status !== "cancelled" ? "subscription.cancelled"
      : d.status === "suspended" && before?.status !== "suspended" ? "subscription.suspended"
      : before && before.status !== "active" && d.status === "active" ? "subscription.reactivated"
      : "subscription.changed";
    await audit(session, action, { type: "profile", id: d.user_id, label: client.email }, { before, after: { plan_id: d.plan_id, status: d.status, current_period_end: d.current_period_end } });
  }, "Assinatura atualizada");
}

// ---------------------------------------------------------------------------
// Planos
// ---------------------------------------------------------------------------
export async function savePlanAction(input: unknown) {
  return adminAction(planSchema, input, async (d, { supabase, session }) => {
    const row = {
      slug: d.slug,
      name: d.name,
      description: d.description ?? "",
      price_cents: d.price,
      billing_interval: d.billing_interval,
      max_bank_accounts: d.max_bank_accounts,
      max_credit_cards: d.max_credit_cards,
      max_transactions_per_month: d.max_transactions_per_month,
      max_goals: d.max_goals,
      features: d.features,
      is_active: d.is_active,
      sort_order: d.sort_order,
    };
    if (d.id) {
      const { error } = await supabase.from("plans").update(row).eq("id", d.id);
      if (error) return { error };
      await audit(session, "plan.updated", { type: "plan", id: d.id, label: d.name }, row);
      return;
    }
    const { data, error } = await supabase.from("plans").insert(row).select("id").single();
    if (error) return { error };
    await audit(session, "plan.created", { type: "plan", id: data.id, label: d.name }, row);
  }, "Plano salvo");
}

export async function deletePlanAction(id: string) {
  return adminAction(idSchema, { id }, async (d, { supabase, session }) => {
    const { data: plan } = await supabase.from("plans").select("name, is_default").eq("id", d.id).maybeSingle();
    if (!plan) return { error: P("Plano não encontrado.") };
    if (plan.is_default) return { error: P("O plano padrão do sistema não pode ser excluído.") };
    const { count } = await supabase.from("subscriptions").select("id", { count: "exact", head: true }).eq("plan_id", d.id);
    if ((count ?? 0) > 0) return { error: P(`Há ${count} assinatura(s) neste plano. Migre os clientes ou desative o plano.`) };
    const { error } = await supabase.from("plans").delete().eq("id", d.id);
    if (error) return { error };
    await audit(session, "plan.deleted", { type: "plan", id: d.id, label: plan.name });
  }, "Plano excluído");
}

// ---------------------------------------------------------------------------
// Configurações da plataforma
// ---------------------------------------------------------------------------
export async function updateSettingsAction(input: unknown) {
  return adminAction(settingsSchema, input, async (d, { supabase, session }) => {
    const { error } = await supabase.from("platform_settings").update({ ...d, updated_by: session.userId }).eq("id", true);
    if (error) return { error };
    await audit(session, "settings.updated", { type: "settings", label: d.platform_name }, d);
  }, "Configurações salvas");
}
