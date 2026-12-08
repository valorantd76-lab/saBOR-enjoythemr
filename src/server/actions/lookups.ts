"use server";

import { z } from "zod";
import { actionClient } from "@/server/auth/session";
import { createSupabaseServerClient } from "@/server/supabase/server";

export async function getCardPurchase(id: string) {
  if (!z.uuid().safeParse(id).success || !(await actionClient())) return null;
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("card_purchases")
    .select("id,card_id,description,total_amount_cents,installments,purchase_date,category_id,notes")
    .eq("id", id)
    .single();
  return data ? { ...data, total_amount_cents: Number(data.total_amount_cents) } : null;
}
