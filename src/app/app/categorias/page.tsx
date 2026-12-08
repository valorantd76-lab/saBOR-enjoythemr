import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/misc";
import { requireClient } from "@/server/auth/session";
import { getCategories } from "@/server/queries/finance";
import { createSupabaseServerClient } from "@/server/supabase/server";
import { CategoriesView } from "@/features/categories/categories-view";

export const metadata: Metadata = { title: "Categorias" };

export default async function CategoriesPage() {
  await requireClient();
  const supabase = await createSupabaseServerClient();
  const [categories, { data: tx }] = await Promise.all([
    getCategories(),
    supabase.from("transactions").select("category_id").not("category_id", "is", null).limit(100000),
  ]);
  const usage: Record<string, number> = {};
  for (const t of tx ?? []) usage[t.category_id as string] = (usage[t.category_id as string] ?? 0) + 1;
  return (
    <>
      <PageHeader title="Categorias" description="Personalize as categorias. Desativar não altera o histórico." />
      <CategoriesView categories={categories} usage={usage} />
    </>
  );
}
