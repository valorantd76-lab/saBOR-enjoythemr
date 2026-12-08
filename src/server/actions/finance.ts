"use server";

import { z } from "zod";
import { clientAction } from "./_helpers";
import { uuid } from "@/lib/validation/common";
import {
  bankAccountSchema, billSchema, budgetSchema, cardPurchaseSchema, categorySchema, creditCardSchema,
  goalContributionSchema, goalSchema, invoicePaymentSchema, payBillSchema, transactionSchema, transferSchema,
} from "@/lib/validation/finance";

const idSchema = z.object({ id: uuid });

/* ------------------------------ Lançamentos ------------------------------ */

function txRow(d: z.output<typeof transactionSchema>) {
  return {
    type: d.type,
    description: d.description,
    amount_cents: d.amount,
    date: d.date,
    category_id: d.category_id,
    account_id: d.account_id,
    status: d.status,
    payment_method: d.payment_method,
    notes: d.notes,
  };
}

export async function createTransaction(input: unknown) {
  return clientAction(transactionSchema, input, async (d, { supabase }) => {
    const { data, error } = await supabase.from("transactions").insert(txRow(d)).select("id").single();
    return { error, data: data?.id as string | undefined };
  }, "Lançamento criado");
}

export async function updateTransaction(input: unknown) {
  return clientAction(transactionSchema.extend({ id: uuid }), input, async (d, { supabase }) => {
    const { data: current } = await supabase.from("transactions").select("card_id,bill_id").eq("id", d.id).single();
    if (!current) return { error: { code: "PGRST116" } };
    // lançamentos controlados (cartão/conta) aceitam apenas descrição, categoria e observações
    const row = current.card_id || current.bill_id
      ? { description: d.description, category_id: d.category_id, notes: d.notes }
      : txRow(d);
    const { error } = await supabase.from("transactions").update(row).eq("id", d.id);
    return { error };
  }, "Lançamento atualizado");
}

export async function deleteTransaction(id: string) {
  return clientAction(idSchema, { id }, async (d, { supabase }) => {
    const { data: atts } = await supabase.from("transaction_attachments").select("storage_path").eq("transaction_id", d.id);
    const { error } = await supabase.from("transactions").delete().eq("id", d.id);
    if (!error && atts?.length) {
      await supabase.storage.from("attachments").remove(atts.map((a) => a.storage_path));
    }
    return { error };
  }, "Lançamento excluído");
}

export async function duplicateTransaction(id: string) {
  return clientAction(idSchema, { id }, async (d, { supabase }) => {
    const { data: t, error } = await supabase.from("transactions").select("*").eq("id", d.id).single();
    if (error || !t) return { error: error ?? { code: "PGRST116" } };
    if (t.card_id) {
      const { data: p } = await supabase.from("card_purchases").select("*").eq("id", t.purchase_id).single();
      if (!p) return { error: { code: "PGRST116" } };
      const r = await supabase.rpc("create_card_purchase", {
        p_card_id: p.card_id, p_description: `${p.description} (cópia)`, p_total_cents: p.total_amount_cents,
        p_installments: p.installments, p_purchase_date: p.purchase_date, p_category_id: p.category_id, p_notes: p.notes,
      });
      return { error: r.error };
    }
    const { error: e2 } = await supabase.from("transactions").insert({
      type: t.type, description: `${t.description} (cópia)`.slice(0, 140), amount_cents: t.amount_cents, date: t.date,
      category_id: t.category_id, account_id: t.account_id, status: t.status, payment_method: t.payment_method, notes: t.notes,
    });
    return { error: e2 };
  }, "Lançamento duplicado");
}

/* ------------------------------- Anexos -------------------------------- */

const ALLOWED_MIME = ["image/png", "image/jpeg", "image/webp", "application/pdf", "text/plain", "text/csv"];
const MAX_BYTES = 10 * 1024 * 1024;

export async function uploadAttachment(formData: FormData) {
  const transactionId = String(formData.get("transaction_id") ?? "");
  const file = formData.get("file");
  return clientAction(z.object({ id: uuid }), { id: transactionId }, async (d, { supabase, session }) => {
    if (!(file instanceof File) || file.size === 0) return { error: { code: "22023", message: "Selecione um arquivo" } };
    if (file.size > MAX_BYTES) return { error: { code: "22023", message: "Arquivo maior que 10 MB" } };
    if (!ALLOWED_MIME.includes(file.type)) {
      return { error: { code: "22023", message: "Tipo de arquivo não permitido (PNG, JPG, WEBP, PDF, TXT, CSV)" } };
    }
    const { data: tx } = await supabase.from("transactions").select("id").eq("id", d.id).single();
    if (!tx) return { error: { code: "PGRST116" } };
    const safeName = file.name.normalize("NFKD").replace(/[^\w.\-]+/g, "_").slice(-120) || "arquivo";
    const path = `${session.userId}/${d.id}/${crypto.randomUUID()}-${safeName}`;
    const up = await supabase.storage.from("attachments").upload(path, file, { contentType: file.type, upsert: false });
    if (up.error) return { error: { code: "22023", message: "Falha ao enviar o arquivo" } };
    const { error } = await supabase.from("transaction_attachments").insert({
      transaction_id: d.id, storage_path: path, file_name: file.name.slice(0, 200), mime_type: file.type, size_bytes: file.size,
    });
    if (error) await supabase.storage.from("attachments").remove([path]);
    return { error };
  }, "Anexo enviado");
}

export async function deleteAttachment(id: string) {
  return clientAction(idSchema, { id }, async (d, { supabase }) => {
    const { data: att } = await supabase.from("transaction_attachments").select("storage_path").eq("id", d.id).single();
    if (!att) return { error: { code: "PGRST116" } };
    const { error } = await supabase.from("transaction_attachments").delete().eq("id", d.id);
    if (!error) await supabase.storage.from("attachments").remove([att.storage_path]);
    return { error };
  }, "Anexo removido");
}

/* --------------------------- Contas bancárias --------------------------- */

const accountRow = (d: z.output<typeof bankAccountSchema>) => ({
  name: d.name, bank: d.bank, type: d.type, initial_balance_cents: d.initial_balance, color: d.color,
});

export async function createBankAccount(input: unknown) {
  return clientAction(bankAccountSchema, input, async (d, { supabase }) => {
    const { error } = await supabase.from("bank_accounts").insert(accountRow(d));
    return { error };
  }, "Conta criada");
}

export async function updateBankAccount(input: unknown) {
  return clientAction(bankAccountSchema.extend({ id: uuid }), input, async (d, { supabase }) => {
    const { error } = await supabase.from("bank_accounts").update(accountRow(d)).eq("id", d.id);
    return { error };
  }, "Conta atualizada");
}

export async function setBankAccountArchived(id: string, archived: boolean) {
  return clientAction(z.object({ id: uuid, archived: z.boolean() }), { id, archived }, async (d, { supabase }) => {
    const { error } = await supabase.from("bank_accounts").update({ is_archived: d.archived }).eq("id", d.id);
    return { error };
  }, archived ? "Conta arquivada" : "Conta reativada");
}

export async function deleteBankAccount(id: string) {
  return clientAction(idSchema, { id }, async (d, { supabase }) => {
    // validação explícita para mensagem clara (o banco também impede)
    const checks = await Promise.all([
      supabase.from("transactions").select("id", { count: "exact", head: true }).eq("account_id", d.id),
      supabase.from("transfers").select("id", { count: "exact", head: true }).or(`from_account_id.eq.${d.id},to_account_id.eq.${d.id}`),
      supabase.from("invoice_payments").select("id", { count: "exact", head: true }).eq("account_id", d.id),
    ]);
    const used = checks.reduce((s, c) => s + (c.count ?? 0), 0);
    if (used > 0) {
      return {
        error: {
          code: "22023",
          message: `Esta conta possui ${used} movimentação(ões) e não pode ser excluída. Arquive-a para ocultá-la sem perder o histórico.`,
        },
      };
    }
    const { error } = await supabase.from("bank_accounts").delete().eq("id", d.id);
    return { error };
  }, "Conta excluída");
}

/* ----------------------------- Transferências ---------------------------- */

const transferRow = (d: z.output<typeof transferSchema>) => ({
  from_account_id: d.from_account_id, to_account_id: d.to_account_id, amount_cents: d.amount, date: d.date, description: d.description,
});

export async function createTransfer(input: unknown) {
  return clientAction(transferSchema, input, async (d, { supabase }) => {
    const { error } = await supabase.from("transfers").insert(transferRow(d));
    return { error };
  }, "Transferência registrada");
}

export async function updateTransfer(input: unknown) {
  const schema = z.intersection(transferSchema, z.object({ id: uuid }));
  return clientAction(schema, input, async (d, { supabase }) => {
    const { error } = await supabase.from("transfers").update(transferRow(d)).eq("id", d.id);
    return { error };
  }, "Transferência atualizada");
}

export async function deleteTransfer(id: string) {
  return clientAction(idSchema, { id }, async (d, { supabase }) => {
    const { error } = await supabase.from("transfers").delete().eq("id", d.id);
    return { error };
  }, "Transferência excluída");
}

/* ------------------------------- Cartões -------------------------------- */

const cardRow = (d: z.output<typeof creditCardSchema>) => ({
  name: d.name, brand: d.brand, last_digits: d.last_digits, limit_cents: d.limit, closing_day: d.closing_day,
  due_day: d.due_day, color: d.color, default_account_id: d.default_account_id,
});

export async function createCreditCard(input: unknown) {
  return clientAction(creditCardSchema, input, async (d, { supabase }) => {
    const { error } = await supabase.from("credit_cards").insert(cardRow(d));
    return { error };
  }, "Cartão cadastrado");
}

export async function updateCreditCard(input: unknown) {
  return clientAction(creditCardSchema.extend({ id: uuid }), input, async (d, { supabase }) => {
    const { error } = await supabase.from("credit_cards").update(cardRow(d)).eq("id", d.id);
    return { error };
  }, "Cartão atualizado");
}

export async function setCreditCardArchived(id: string, archived: boolean) {
  return clientAction(z.object({ id: uuid, archived: z.boolean() }), { id, archived }, async (d, { supabase }) => {
    const { error } = await supabase.from("credit_cards").update({ is_archived: d.archived }).eq("id", d.id);
    return { error };
  }, archived ? "Cartão arquivado" : "Cartão reativado");
}

export async function deleteCreditCard(id: string) {
  return clientAction(idSchema, { id }, async (d, { supabase }) => {
    const { count } = await supabase.from("card_purchases").select("id", { count: "exact", head: true }).eq("card_id", d.id);
    if ((count ?? 0) > 0) {
      return { error: { code: "22023", message: "O cartão possui compras registradas. Arquive-o para preservar o histórico." } };
    }
    const { error } = await supabase.from("credit_cards").delete().eq("id", d.id);
    return { error };
  }, "Cartão excluído");
}

export async function createCardPurchase(input: unknown) {
  return clientAction(cardPurchaseSchema, input, async (d, { supabase }) => {
    const { error } = await supabase.rpc("create_card_purchase", {
      p_card_id: d.card_id, p_description: d.description, p_total_cents: d.amount, p_installments: d.installments,
      p_purchase_date: d.purchase_date, p_category_id: d.category_id, p_notes: d.notes,
    });
    return { error };
  }, "Compra registrada");
}

export async function updateCardPurchase(input: unknown) {
  return clientAction(cardPurchaseSchema.extend({ id: uuid }), input, async (d, { supabase }) => {
    const { error } = await supabase.rpc("update_card_purchase", {
      p_purchase_id: d.id, p_card_id: d.card_id, p_description: d.description, p_total_cents: d.amount,
      p_installments: d.installments, p_purchase_date: d.purchase_date, p_category_id: d.category_id, p_notes: d.notes,
    });
    return { error };
  }, "Compra atualizada");
}

export async function deleteCardPurchase(id: string) {
  return clientAction(idSchema, { id }, async (d, { supabase }) => {
    const { error } = await supabase.rpc("delete_card_purchase", { p_purchase_id: d.id });
    return { error };
  }, "Compra excluída");
}

export async function payInvoice(input: unknown) {
  return clientAction(invoicePaymentSchema, input, async (d, { supabase }) => {
    const { error } = await supabase.rpc("pay_invoice", {
      p_invoice_id: d.invoice_id, p_account_id: d.account_id, p_amount_cents: d.amount, p_payment_date: d.payment_date, p_notes: d.notes,
    });
    return { error };
  }, "Pagamento da fatura registrado");
}

export async function deleteInvoicePayment(id: string) {
  return clientAction(idSchema, { id }, async (d, { supabase }) => {
    const { error } = await supabase.from("invoice_payments").delete().eq("id", d.id);
    return { error };
  }, "Pagamento estornado");
}

/* -------------------------- Contas a pagar/receber ------------------------- */

const billRow = (d: z.output<typeof billSchema>) => ({
  kind: d.kind, description: d.description, amount_cents: d.amount, due_date: d.due_date, category_id: d.category_id,
  account_id: d.account_id, recurrence: d.recurrence, recurrence_end_date: d.recurrence === "none" ? null : d.recurrence_end_date,
  reminder_days_before: d.reminder_days_before, notes: d.notes,
});

export async function createBill(input: unknown) {
  return clientAction(billSchema, input, async (d, { supabase }) => {
    const { error } = await supabase.from("bills").insert(billRow(d));
    if (!error && d.recurrence !== "none") await supabase.rpc("ensure_bill_occurrences", {});
    return { error };
  }, "Conta cadastrada");
}

export async function updateBill(input: unknown) {
  const schema = z.intersection(billSchema, z.object({ id: uuid }));
  return clientAction(schema, input, async (d, { supabase }) => {
    const { data: current } = await supabase.from("bills").select("status").eq("id", d.id).single();
    if (!current) return { error: { code: "PGRST116" } };
    const row = billRow(d);
    const { error } = await supabase
      .from("bills")
      .update(current.status === "paid"
        ? { description: row.description, category_id: row.category_id, notes: row.notes, reminder_days_before: row.reminder_days_before }
        : row)
      .eq("id", d.id);
    return { error };
  }, "Conta atualizada");
}

export async function deleteBill(id: string) {
  return clientAction(idSchema, { id }, async (d, { supabase }) => {
    const { error } = await supabase.from("bills").delete().eq("id", d.id);
    return { error };
  }, "Conta excluída");
}

export async function payBill(input: unknown) {
  return clientAction(payBillSchema, input, async (d, { supabase }) => {
    const { error } = await supabase.rpc("pay_bill", {
      p_bill_id: d.bill_id, p_account_id: d.account_id, p_amount_cents: d.amount, p_paid_date: d.paid_date,
      p_payment_method: d.payment_method,
    });
    return { error };
  }, "Pagamento registrado");
}

export async function reopenBill(id: string) {
  return clientAction(idSchema, { id }, async (d, { supabase }) => {
    const { error } = await supabase.rpc("reopen_bill", { p_bill_id: d.id });
    return { error };
  }, "Pagamento estornado");
}

export async function cancelBill(id: string) {
  return clientAction(idSchema, { id }, async (d, { supabase }) => {
    const { error } = await supabase.rpc("cancel_bill", { p_bill_id: d.id });
    return { error };
  }, "Conta cancelada");
}

export async function stopBillRecurrence(id: string) {
  return clientAction(idSchema, { id }, async (d, { supabase }) => {
    const { data: b } = await supabase.from("bills").select("series_id").eq("id", d.id).single();
    if (!b) return { error: { code: "PGRST116" } };
    const { error } = await supabase.from("bills").update({ recurrence: "none" }).eq("series_id", b.series_id);
    return { error };
  }, "Recorrência encerrada");
}

/* ------------------------------ Categorias ------------------------------ */

export async function createCategory(input: unknown) {
  return clientAction(categorySchema, input, async (d, { supabase }) => {
    const { error } = await supabase.from("categories").insert(d);
    return { error };
  }, "Categoria criada");
}

export async function updateCategory(input: unknown) {
  return clientAction(categorySchema.extend({ id: uuid }), input, async (d, { supabase }) => {
    const { error } = await supabase.from("categories").update({ name: d.name, type: d.type, color: d.color }).eq("id", d.id);
    return { error };
  }, "Categoria atualizada");
}

export async function setCategoryActive(id: string, active: boolean) {
  return clientAction(z.object({ id: uuid, active: z.boolean() }), { id, active }, async (d, { supabase }) => {
    const { error } = await supabase.from("categories").update({ is_active: d.active }).eq("id", d.id);
    return { error };
  }, active ? "Categoria reativada" : "Categoria desativada");
}

/* ------------------------------ Orçamentos ------------------------------ */

export async function upsertBudget(input: unknown) {
  return clientAction(budgetSchema, input, async (d, { supabase }) => {
    let q = supabase.from("budgets").select("id").eq("month", d.month);
    q = d.category_id ? q.eq("category_id", d.category_id) : q.is("category_id", null);
    const { data: existing } = await q.maybeSingle();
    const row = { category_id: d.category_id, month: d.month, amount_cents: d.amount, alert_threshold: d.alert_threshold };
    const { error } = existing
      ? await supabase.from("budgets").update(row).eq("id", existing.id)
      : await supabase.from("budgets").insert(row);
    return { error };
  }, "Orçamento salvo");
}

export async function deleteBudget(id: string) {
  return clientAction(idSchema, { id }, async (d, { supabase }) => {
    const { error } = await supabase.from("budgets").delete().eq("id", d.id);
    return { error };
  }, "Orçamento removido");
}

export async function copyBudgets(fromMonth: string, toMonth: string) {
  const schema = z.object({ from: z.string().regex(/^\d{4}-\d{2}-01$/), to: z.string().regex(/^\d{4}-\d{2}-01$/) });
  return clientAction(schema, { from: fromMonth, to: toMonth }, async (d, { supabase }) => {
    const { data: src } = await supabase.from("budgets").select("category_id,amount_cents,alert_threshold").eq("month", d.from);
    if (!src?.length) return { error: { code: "22023", message: "Não há orçamentos no mês anterior para copiar" } };
    const { data: dst } = await supabase.from("budgets").select("category_id").eq("month", d.to);
    const existing = new Set((dst ?? []).map((b) => b.category_id ?? "geral"));
    const rows = src.filter((b) => !existing.has(b.category_id ?? "geral")).map((b) => ({ ...b, month: d.to }));
    if (!rows.length) return { message: "Os orçamentos já existem neste mês" };
    const { error } = await supabase.from("budgets").insert(rows);
    return { error, message: `${rows.length} orçamento(s) copiado(s)` };
  });
}

/* -------------------------------- Metas --------------------------------- */

const goalRow = (d: z.output<typeof goalSchema>) => ({
  name: d.name, target_cents: d.target, deadline: d.deadline, color: d.color, notes: d.notes,
});

export async function createGoal(input: unknown) {
  return clientAction(goalSchema, input, async (d, { supabase }) => {
    const { error } = await supabase.from("goals").insert(goalRow(d));
    return { error };
  }, "Meta criada");
}

export async function updateGoal(input: unknown) {
  return clientAction(goalSchema.extend({ id: uuid }), input, async (d, { supabase }) => {
    const { error } = await supabase.from("goals").update(goalRow(d)).eq("id", d.id);
    return { error };
  }, "Meta atualizada");
}

export async function deleteGoal(id: string) {
  return clientAction(idSchema, { id }, async (d, { supabase }) => {
    const { error } = await supabase.from("goals").delete().eq("id", d.id);
    return { error };
  }, "Meta excluída");
}

export async function addGoalContribution(input: unknown) {
  return clientAction(goalContributionSchema, input, async (d, { supabase }) => {
    const { error } = await supabase.from("goal_contributions").insert({
      goal_id: d.goal_id, amount_cents: d.amount, date: d.date, notes: d.notes,
    });
    return { error };
  }, "Movimentação registrada na meta");
}

export async function deleteGoalContribution(id: string) {
  return clientAction(idSchema, { id }, async (d, { supabase }) => {
    const { error } = await supabase.from("goal_contributions").delete().eq("id", d.id);
    return { error };
  }, "Movimentação removida");
}
