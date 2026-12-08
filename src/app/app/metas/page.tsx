import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/misc";
import { requireClient } from "@/server/auth/session";
import { createSupabaseServerClient } from "@/server/supabase/server";
import { todayISO } from "@/lib/dates";
import { GoalsView } from "@/features/goals/goals-view";
import type { GoalContribution, GoalView } from "@/types/database";

export const metadata: Metadata = { title: "Metas" };

export default async function GoalsPage() {
  const session = await requireClient();
  const supabase = await createSupabaseServerClient();
  const [{ data: goals }, { data: contributions }] = await Promise.all([
    supabase.from("v_goals").select("*").order("created_at"),
    supabase.from("goal_contributions").select("*").order("date", { ascending: false }).limit(2000),
  ]);
  return (
    <>
      <PageHeader title="Metas financeiras" description="Objetivos com valor desejado, acumulado e prazo." />
      <GoalsView goals={(goals ?? []) as GoalView[]} contributions={(contributions ?? []) as GoalContribution[]} today={todayISO(session.profile.timezone)} />
    </>
  );
}
