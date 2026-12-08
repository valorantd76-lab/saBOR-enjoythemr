import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays, isValidISODate } from "@/lib/dates";
import type { BillView } from "@/types/database";

export interface BillFilters {
  kind: "payable" | "receivable";
  status: "open" | "overdue" | "paid" | "cancelled" | "all";
  from: string;
  to: string;
}

export function parseBillFilters(sp: Record<string, string | undefined>, today: string): BillFilters {
  const status = (["open", "overdue", "paid", "cancelled", "all"] as const).find((s) => s === sp.status) ?? "open";
  return {
    kind: sp.tipo === "receivable" ? "receivable" : "payable",
    status,
    from: sp.de && isValidISODate(sp.de) ? sp.de : addDays(today, -365),
    to: sp.ate && isValidISODate(sp.ate) ? sp.ate : addDays(today, 90),
  };
}

export async function listBills(supabase: SupabaseClient, f: BillFilters, today: string) {
  let q = supabase.from("v_bills").select("*").eq("kind", f.kind).gte("due_date", f.from).lte("due_date", f.to);
  if (f.status === "open") q = q.eq("status", "pending");
  if (f.status === "overdue") q = q.eq("status", "pending").lt("due_date", today);
  if (f.status === "paid") q = q.eq("status", "paid");
  if (f.status === "cancelled") q = q.eq("status", "cancelled");
  const { data } = await q.order("due_date", { ascending: f.status !== "paid" }).limit(1000);
  return ((data ?? []) as BillView[]).map((b) => ({
    ...b,
    amount_cents: Number(b.amount_cents),
    paid_amount_cents: b.paid_amount_cents === null ? null : Number(b.paid_amount_cents),
  }));
}
