import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { TransactionFilters } from "@/lib/validation/filters";

export const TX_SELECT =
  "id,type,description,amount_cents,date,status,payment_method,notes,category_id,account_id,card_id,invoice_id,purchase_id,bill_id,installment_number,installment_total,created_at," +
  "category:categories(id,name,color),account:bank_accounts(id,name,color),card:credit_cards(id,name,color),attachments:transaction_attachments(id)";

/** Escapa curingas do LIKE digitados pelo usuário. */
const likeEscape = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function applyTransactionFilters<Q extends { eq: any; gte: any; lte: any; ilike: any; is: any; not: any }>(q: Q, f: TransactionFilters): Q {
  let r = q.gte("date", f.period.from).lte("date", f.period.to);
  if (f.type) r = r.eq("type", f.type);
  if (f.status) r = r.eq("status", f.status);
  if (f.categoryId) r = r.eq("category_id", f.categoryId);
  if (f.accountId) r = r.eq("account_id", f.accountId);
  if (f.cardId) r = r.eq("card_id", f.cardId);
  if (f.q) r = r.ilike("description", `%${likeEscape(f.q)}%`);
  return r;
}

export async function listTransactions(supabase: SupabaseClient, f: TransactionFilters, opts: { all?: boolean } = {}) {
  const sortCol = f.sort === "amount" ? "amount_cents" : f.sort;
  let q = applyTransactionFilters(supabase.from("transactions").select(TX_SELECT, { count: "exact" }), f)
    .order(sortCol, { ascending: f.dir === "asc" })
    .order("created_at", { ascending: false });
  if (opts.all) q = q.limit(20000);
  else q = q.range((f.page - 1) * f.pageSize, f.page * f.pageSize - 1);
  const { data, count, error } = await q;
  if (error) throw error;
  return { rows: (data ?? []) as unknown as TransactionRow[], count: count ?? 0 };
}

export async function sumTransactions(supabase: SupabaseClient, f: TransactionFilters) {
  const { data } = await applyTransactionFilters(
    supabase.from("transactions").select("type,amount_cents,status"),
    f,
  ).limit(50000);
  let income = 0;
  let expense = 0;
  for (const r of data ?? []) {
    if (r.status !== "paid") continue;
    if (r.type === "income") income += Number(r.amount_cents);
    else expense += Number(r.amount_cents);
  }
  return { income, expense, net: income - expense };
}

export interface TransactionRow {
  id: string;
  type: "income" | "expense";
  description: string;
  amount_cents: number;
  date: string;
  status: "paid" | "pending";
  payment_method: string | null;
  notes: string | null;
  category_id: string | null;
  account_id: string | null;
  card_id: string | null;
  invoice_id: string | null;
  purchase_id: string | null;
  bill_id: string | null;
  installment_number: number | null;
  installment_total: number | null;
  created_at: string;
  category: { id: string; name: string; color: string } | null;
  account: { id: string; name: string; color: string } | null;
  card: { id: string; name: string; color: string } | null;
  attachments: { id: string }[];
}
