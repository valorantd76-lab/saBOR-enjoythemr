import { Shell, type NavGroup } from "@/components/layout/shell";
import { requireClient } from "@/server/auth/session";
import { getPlatformSettings } from "@/server/queries/platform";
import { getReminders } from "@/server/queries/finance";

const NAV: NavGroup[] = [
  {
    items: [
      { href: "/app", label: "Dashboard", icon: "dashboard", exact: true },
      { href: "/app/lancamentos", label: "Receitas e despesas", icon: "transactions" },
      { href: "/app/contas", label: "Contas bancárias", icon: "accounts" },
      { href: "/app/cartoes", label: "Cartões de crédito", icon: "cards" },
      { href: "/app/contas-a-pagar", label: "Pagar e receber", icon: "bills" },
    ],
  },
  {
    label: "Planejamento",
    items: [
      { href: "/app/orcamentos", label: "Orçamentos", icon: "budgets" },
      { href: "/app/metas", label: "Metas", icon: "goals" },
      { href: "/app/relatorios", label: "Relatórios", icon: "reports" },
    ],
  },
  {
    label: "Configurações",
    items: [
      { href: "/app/categorias", label: "Categorias", icon: "categories" },
      { href: "/app/perfil", label: "Meu perfil", icon: "profile" },
    ],
  },
];

export default async function ClientLayout({ children }: { children: React.ReactNode }) {
  const session = await requireClient();
  const [settings, reminders] = await Promise.all([getPlatformSettings(), getReminders(session.profile.timezone)]);
  return (
    <Shell
      groups={NAV}
      brand={{ name: settings.platform_name, logoUrl: settings.logo_url }}
      user={{ name: session.profile.full_name, email: session.email, profileHref: "/app/perfil" }}
      notifications={reminders}
    >
      {children}
    </Shell>
  );
}
