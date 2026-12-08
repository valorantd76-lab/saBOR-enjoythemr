"use client";

import * as DM from "@radix-ui/react-dropdown-menu";
import Link from "next/link";
import { AlertTriangle, Bell, CalendarClock, PiggyBank } from "lucide-react";
import { cn } from "@/lib/utils";

export interface NotificationItem {
  id: string;
  kind: "overdue" | "due-soon" | "budget";
  title: string;
  description: string;
  href: string;
}

const ICONS = { overdue: AlertTriangle, "due-soon": CalendarClock, budget: PiggyBank };

export function Notifications({ items }: { items: NotificationItem[] }) {
  return (
    <DM.Root>
      <DM.Trigger
        className="relative rounded-md p-2 text-muted outline-none transition-colors hover:bg-surface-2 hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary"
        aria-label={`Lembretes${items.length ? ` (${items.length})` : ""}`}
      >
        <Bell className="h-[18px] w-[18px]" />
        {items.length > 0 && (
          <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-semibold text-white">
            {items.length > 9 ? "9+" : items.length}
          </span>
        )}
      </DM.Trigger>
      <DM.Portal>
        <DM.Content align="end" sideOffset={8} className="z-50 w-[min(22rem,calc(100vw-1.5rem))] rounded-xl border border-border bg-surface p-1.5 shadow-xl animate-fade-in">
          <p className="px-2.5 py-2 text-sm font-semibold">Lembretes</p>
          <DM.Separator className="my-1 h-px bg-border" />
          {items.length === 0 ? (
            <p className="px-2.5 py-6 text-center text-sm text-muted">Nenhum lembrete no momento.</p>
          ) : (
            <div className="max-h-96 overflow-y-auto">
              {items.map((n) => {
                const Icon = ICONS[n.kind];
                return (
                  <DM.Item key={n.id} asChild>
                    <Link href={n.href} className="flex gap-3 rounded-lg px-2.5 py-2 outline-none hover:bg-surface-2 focus:bg-surface-2">
                      <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", n.kind === "overdue" ? "text-danger" : n.kind === "budget" ? "text-warning" : "text-primary")} />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{n.title}</p>
                        <p className="text-xs text-muted">{n.description}</p>
                      </div>
                    </Link>
                  </DM.Item>
                );
              })}
            </div>
          )}
        </DM.Content>
      </DM.Portal>
    </DM.Root>
  );
}
