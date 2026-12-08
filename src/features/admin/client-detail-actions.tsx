"use client";

import { Button } from "@/components/ui/button";
import { RowMenu } from "../shared/row-menu";
import type { ClientRow } from "@/server/queries/admin";
import type { PlanOption } from "./client-forms";
import { useClientActions } from "./clients-view";

export function ClientDetailActions({ client, plans, defaultPlanId }: { client: ClientRow; plans: PlanOption[]; defaultPlanId: string | null }) {
  const actions = useClientActions();
  const items = actions.items(client);
  return (
    <>
      <div className="hidden flex-wrap gap-2 sm:flex">
        {items.filter((i) => !i.hidden).map((i) => (
          <Button key={i.label} variant={i.danger ? "danger" : "outline"} size="sm" onClick={i.onSelect}>{i.icon}{i.label}</Button>
        ))}
      </div>
      <div className="sm:hidden"><RowMenu items={items} label="Ações do cliente" /></div>
      {actions.dialogs(plans, defaultPlanId)}
    </>
  );
}
