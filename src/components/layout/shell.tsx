"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Menu, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Brand } from "./brand";
import { NAV_ICONS, type NavIcon } from "./nav-icons";
import { ThemeToggle } from "./theme-toggle";
import { UserMenu } from "./user-menu";
import { Notifications, type NotificationItem } from "./notifications";

export interface NavItem {
  href: string;
  label: string;
  icon: NavIcon;
  exact?: boolean;
}

export interface NavGroup {
  label?: string;
  items: NavItem[];
}

function isActive(pathname: string, item: NavItem) {
  return item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);
}

function NavList({ groups, pathname, onNavigate }: { groups: NavGroup[]; pathname: string; onNavigate?: () => void }) {
  return (
    <nav className="space-y-5" aria-label="Navegação principal">
      {groups.map((g, gi) => (
        <div key={gi}>
          {g.label && <p className="mb-1.5 px-2.5 text-[11px] font-medium tracking-wider text-muted uppercase">{g.label}</p>}
          <ul className="space-y-0.5">
            {g.items.map((item) => {
              const Icon = NAV_ICONS[item.icon];
              const active = isActive(pathname, item);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "group flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors",
                      active
                        ? "bg-surface-2 font-medium text-foreground"
                        : "text-muted hover:bg-surface-2/70 hover:text-foreground",
                    )}
                  >
                    <Icon className={cn("h-4 w-4 shrink-0", active ? "text-primary" : "")} aria-hidden />
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function Shell({
  groups,
  brand,
  user,
  badge,
  notifications,
  children,
}: {
  groups: NavGroup[];
  brand: { name: string; logoUrl: string | null };
  user: { name: string; email: string; profileHref?: string };
  badge?: ReactNode;
  notifications?: NotificationItem[];
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[248px_1fr]">
      {/* Menu lateral (desktop) */}
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-border bg-surface lg:flex">
        <div className="flex h-14 items-center gap-2 border-b border-border px-4">
          <Brand name={brand.name} logoUrl={brand.logoUrl} />
          {badge}
        </div>
        <div className="flex-1 overflow-y-auto px-3 py-4">
          <NavList groups={groups} pathname={pathname} />
        </div>
      </aside>

      {/* Menu móvel (gaveta) */}
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-black/50 animate-fade-in" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-[82%] max-w-xs flex-col bg-surface shadow-2xl animate-slide-in-left">
            <div className="flex h-14 items-center justify-between border-b border-border px-4">
              <Brand name={brand.name} logoUrl={brand.logoUrl} />
              <button onClick={() => setOpen(false)} className="rounded-md p-2 text-muted hover:bg-surface-2" aria-label="Fechar menu">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-3 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <NavList groups={groups} pathname={pathname} onNavigate={() => setOpen(false)} />
            </div>
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-40 flex h-14 items-center gap-2 border-b border-border bg-background/80 px-3 backdrop-blur-md sm:px-6">
          <button
            onClick={() => setOpen(true)}
            className="rounded-md p-2 text-muted hover:bg-surface-2 hover:text-foreground lg:hidden"
            aria-label="Abrir menu"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="lg:hidden">
            <Brand name={brand.name} logoUrl={brand.logoUrl} className="[&>span:last-child]:hidden sm:[&>span:last-child]:inline" />
          </div>
          <div className="ml-auto flex items-center gap-1">
            {notifications && <Notifications items={notifications} />}
            <ThemeToggle />
            <UserMenu name={user.name} email={user.email} profileHref={user.profileHref} />
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-6 lg:px-8 lg:py-8 animate-fade-in">
          {children}
        </main>
      </div>
    </div>
  );
}
