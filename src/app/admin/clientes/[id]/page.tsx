import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, ShieldCheck, ShieldOff } from "lucide-react";
import { PageHeader } from "@/components/ui/misc";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { requireSuperAdmin } from "@/server/auth/session";
import { createSupabaseServerClient } from "@/server/supabase/server";
import { getActiveSupportGrant, getClient, listPlans } from "@/server/queries/admin";
import { getPlatformSettings } from "@/server/queries/platform";
import { formatDate, formatDateTime, todayISO } from "@/lib/dates";
import { ClientDetailActions } from "@/features/admin/client-detail-actions";
import { SubscriptionForm } from "@/features/admin/subscription-form";
import { subscriptionBadge } from "@/features/admin/clients-view";
import { AuditList } from "@/features/admin/audit-list";

export const metadata: Metadata = { title: "Cliente" };

export default async function ClientDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSuperAdmin();
  const { id } = await params;
  const client = await getClient(id);
  if (!client) notFound();
  const supabase = await createSupabaseServerClient();
  const today = todayISO(session.profile.timezone);
  const [plans, settings, grant, history] = await Promise.all([
    listPlans(),
    getPlatformSettings(),
    getActiveSupportGrant(id),
    supabase.from("audit_logs").select("id, action, actor_email, target_label, created_at").eq("target_type", "profile").eq("target_id", id).order("created_at", { ascending: false }).limit(20),
  ]);
  const planOptions = plans.map((p) => ({ id: p.id, name: p.name, is_active: p.is_active }));
  const info: [string, React.ReactNode][] = [
    ["E-mail", client.email],
    ["Telefone", client.phone ?? "—"],
    ["Status", <Badge key="s" tone={client.status === "active" ? "success" : "danger"}>{client.status === "active" ? "Ativo" : "Suspenso"}</Badge>],
    ["Cadastro", formatDateTime(client.created_at)],
    ["Último acesso", client.last_sign_in_at ? formatDateTime(client.last_sign_in_at) : "Nunca acessou"],
    ["Fuso horário", client.timezone],
  ];
  if (client.status === "suspended") {
    info.push(["Suspenso em", client.suspended_at ? formatDateTime(client.suspended_at) : "—"], ["Motivo", client.suspended_reason ?? "—"]);
  }
  if (client.must_change_password) info.push(["Senha", <Badge key="p" tone="info">Troca pendente no próximo login</Badge>]);

  return (
    <>
      <Link href="/admin/clientes" className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-foreground">
        <ChevronLeft className="h-4 w-4" /> Clientes
      </Link>
      <PageHeader title={client.full_name} description={client.email} actions={<ClientDetailActions client={client} plans={planOptions} defaultPlanId={settings.default_plan_id} />} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Cadastro" />
          <CardBody>
            <dl className="divide-y divide-border text-sm">
              {info.map(([k, v]) => (
                <div key={k} className="flex items-center justify-between gap-3 py-2">
                  <dt className="text-muted">{k}</dt>
                  <dd className="min-w-0 truncate text-right">{v}</dd>
                </div>
              ))}
            </dl>
          </CardBody>
        </Card>
        <Card>
          <CardHeader
            title="Assinatura"
            description={client.subscriptions ? `Desde ${formatDate(client.subscriptions.started_at)}${client.subscriptions.cancelled_at ? ` · cancelada em ${formatDateTime(client.subscriptions.cancelled_at)}` : ""}` : "Sem assinatura"}
            action={subscriptionBadge(client.subscriptions, today)}
          />
          <CardBody>
            <SubscriptionForm userId={client.id} plans={planOptions} current={client.subscriptions} />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Dados financeiros" description="Privados por padrão" />
          <CardBody className="space-y-3 text-sm">
            {grant ? (
              <>
                <div className="flex items-start gap-2">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden />
                  <p>
                    O cliente autorizou acesso de suporte (somente leitura) até <strong>{formatDateTime(grant.expires_at)}</strong>.
                    <span className="block text-xs text-muted">Motivo informado: {grant.reason}</span>
                  </p>
                </div>
                <Link href={`/admin/suporte/${client.id}`} className={buttonClasses("outline", "sm")}>Abrir visualização de suporte</Link>
                <p className="text-xs text-muted">Cada abertura é registrada na auditoria.</p>
              </>
            ) : (
              <div className="flex items-start gap-2 text-muted">
                <ShieldOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <p>
                  O administrador não tem acesso aos dados financeiros deste cliente. Para um atendimento, o cliente pode conceder uma autorização
                  temporária em <em>Meu perfil → Privacidade e acesso de suporte</em>.
                </p>
              </div>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Histórico administrativo" description="Ações realizadas sobre este cliente" />
          <CardBody><AuditList rows={history.data ?? []} /></CardBody>
        </Card>
      </div>
    </>
  );
}
