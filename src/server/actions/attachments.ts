"use server";

import { z } from "zod";
import { actionClient } from "@/server/auth/session";
import { createSupabaseServerClient } from "@/server/supabase/server";
import type { Attachment } from "@/types/database";

export async function listAttachments(transactionId: string): Promise<Attachment[]> {
  if (!z.uuid().safeParse(transactionId).success) return [];
  if (!(await actionClient())) return [];
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("transaction_attachments")
    .select("*")
    .eq("transaction_id", transactionId)
    .order("created_at");
  return (data ?? []) as Attachment[];
}
