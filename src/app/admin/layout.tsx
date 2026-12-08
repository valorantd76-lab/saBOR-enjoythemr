import { Shell, type NavGroup } from "@/components/layout/shell";
import { requireSuperAdmin } from "@/server/auth/session";
import { getPlatformSettings } from "@/server/queries/platform";

const NAV: NavGroup[] = [
  {
    items: [
      { href: "/admin", label: "Visão geral", icon: "admin", exact: true },
      { href: "/admin/clientes", label: "Gerenciar clientes", icon: "clients" },
      { href: "/admin/planos", label: "Planos", icon: "plans" },
    ],
  },
  {
    label: "Plataforma",
    items: [
      { href: "/admin/configuracoes", label: "Configurações", icon: "settings" },
      { href: "/admin/auditoria", label: "Auditoria", icon: "audit" },
      { href: "/admin/perfil", label: "Meu perfil", icon: "profile" },
    ],
  },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await requireSuperAdmin();
  const settings = await getPlatformSettings();
  return (
    <Shell
      groups={NAV}
      brand={{ name: settings.platform_name, logoUrl: settings.logo_url }}
      badge={<span className="ml-auto rounded-md bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary">Admin</span>}
      user={{ name: session.profile.full_name, email: session.email, profileHref: "/admin/perfil" }}
    >
      {children}
    </Shell>
  );
}
