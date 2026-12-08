"use client";

import * as DM from "@radix-ui/react-dropdown-menu";
import { MoreHorizontal } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface RowMenuItem {
  label: string;
  icon?: ReactNode;
  onSelect: () => void;
  danger?: boolean;
  hidden?: boolean;
}

export function RowMenu({ items, label = "Ações" }: { items: RowMenuItem[]; label?: string }) {
  return (
    <DM.Root>
      <DM.Trigger className="rounded-md p-1.5 text-muted outline-none hover:bg-surface-2 hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary" aria-label={label}>
        <MoreHorizontal className="h-4 w-4" />
      </DM.Trigger>
      <DM.Portal>
        <DM.Content align="end" sideOffset={4} className="z-50 min-w-44 rounded-xl border border-border bg-surface p-1.5 shadow-xl animate-fade-in">
          {items.filter((i) => !i.hidden).map((i) => (
            <DM.Item
              key={i.label}
              onSelect={i.onSelect}
              className={cn(
                "flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-sm outline-none hover:bg-surface-2 focus:bg-surface-2",
                i.danger && "text-danger",
              )}
            >
              {i.icon}
              {i.label}
            </DM.Item>
          ))}
        </DM.Content>
      </DM.Portal>
    </DM.Root>
  );
}
