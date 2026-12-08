"use client";

import * as DM from "@radix-ui/react-dropdown-menu";
import Link from "next/link";
import { useTransition } from "react";
import { LogOut, UserRound } from "lucide-react";
import { initials } from "@/lib/utils";
import { signOutAction } from "@/server/actions/auth";

export function UserMenu({ name, email, profileHref }: { name: string; email: string; profileHref?: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <DM.Root>
      <DM.Trigger
        className="ml-1 flex h-8 w-8 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary outline-none ring-offset-2 ring-offset-background focus-visible:ring-2 focus-visible:ring-primary"
        aria-label="Menu do usuário"
      >
        {initials(name || email) || "?"}
      </DM.Trigger>
      <DM.Portal>
        <DM.Content
          align="end"
          sideOffset={8}
          className="z-50 w-60 rounded-xl border border-border bg-surface p-1.5 shadow-xl animate-fade-in"
        >
          <div className="px-2.5 py-2">
            <p className="truncate text-sm font-medium">{name}</p>
            <p className="truncate text-xs text-muted">{email}</p>
          </div>
          <DM.Separator className="my-1 h-px bg-border" />
          {profileHref && (
            <DM.Item asChild>
              <Link href={profileHref} className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm outline-none hover:bg-surface-2 focus:bg-surface-2">
                <UserRound className="h-4 w-4 text-muted" /> Meu perfil
              </Link>
            </DM.Item>
          )}
          {/* chama a Server Action diretamente: um <form> dentro do item seria desmontado ao fechar o menu */}
          <DM.Item
            onSelect={() => startTransition(() => signOutAction())}
            disabled={pending}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-danger outline-none hover:bg-surface-2 focus:bg-surface-2"
          >
            <LogOut className="h-4 w-4" /> Sair
          </DM.Item>
        </DM.Content>
      </DM.Portal>
    </DM.Root>
  );
}
