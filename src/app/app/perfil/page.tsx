import type { Metadata } from "next";
import { PageHeader, Progress } from "@/components/ui/misc";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { requireClient } from "@/server/auth/session";
import { createSupabaseServerClient } from "@/server/supabase/server";
import { getMySubscription } from "@/server/queries/finance";
import { getPlatformSettings } from "@/server/queries/platform";
import { formatCents } from "@/lib/money";
import { formatDate, formatDateTime } from "@/lib/dates";
import { SUBSCRIPTION_STATUS_LABELS } from "@/lib/labels";
import { ProfileForm } from "@/features/profile/profile-form";
import { ChangePasswordForm } from "@/features/profile/change-password-form";
import { SupportAccess } from "@/features/profile/support-access";
import { ActivityList, type ActivityRow } from "@/features/profile/activity-list";
import type { SupportGrant } from "@/types/database";

/** Mesmo critério do limite no banco: lançamentos criados desde o início do mês (UTC do servidor). */
function monthStartUtc() {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString();
}

export const metadata: Metadata = { title: "Meu perfil" };

export default async function ProfilePage() {
  const session = await requireClient();
  const supabase = await createSupabaseServerClient();
  const [sub, settings, grants, activity, accounts, cards, txMonth, goals] = await Promise.all([
    getMySubscription(session.userId),
    getPlatformSettings(),
    supabase.from("support_access_grants").select("*").order("created_at", { ascending: false }).limit(10),
    supabase.from("activity_logs").select("id, entity, action, summary, created_at, actor_id").order("created_at", { ascending: false }).limit(30),
    supabase.from("bank_accounts").select("id", { count: "exact", head: true }),
    supabase.from("credit_cards").select("id", { count: "exact", head: true }),
    supabase.from("transactions").select("id", { count: "exact", head: true }).or("installment_number.is.null,installment_number.eq.1").gte("created_at", monthStartUtc()),
    supabase.from("goals").select("id", { count: "exact", head: true }),
  ]);
  const plan = sub?.plans;
  const usage = [
    { label: "Contas bancárias", used: accounts.count ?? 0, max: plan?.max_bank_accounts },
    { label: "Cartões de crédito", used: cards.count ?? 0, max: plan?.max_credit_cards },
    { label: "Lançamentos neste mês", used: txMonth.count ?? 0, max: plan?.max_transactions_per_month },
    { label: "Metas", used: goals.count ?? 0, max: plan?.max_goals },
  ];

  return (
    <>
      <PageHeader title="Meu perfil" description="Dados pessoais, segurança, plano e privacidade." />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Dados pessoais" description={`Cliente desde ${formatDate(session.profile.created_at.slice(0, 10))}${session.profile.last_sign_in_at ? ` · último acesso ${formatDateTime(session.profile.last_sign_in_at)}` : ""}`} />
          <CardBody>
            <ProfileForm email={session.email} initial={session.profile} />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Alterar senha" description="Por segurança, confirme a senha atual." />
          <CardBody>
            <ChangePasswordForm />
          </CardBody>
        </Card>
        <Card>
          <CardHeader
            title="Meu plano"
            description={sub?.current_period_end ? `Válido até ${formatDate(sub.current_period_end)}` : "Sem data de vencimento"}
            action={sub ? <Badge tone={sub.status === "active" ? "success" : "warning"}>{SUBSCRIPTION_STATUS_LABELS[sub.status]}</Badge> : null}
          />
          <CardBody className="space-y-4">
            {plan ? (
              <>
                <div>
                  <p className="text-lg font-semibold">{plan.name}</p>
                  <p className="text-sm text-muted">
                    {Number(plan.price_cents) === 0 ? "Gratuito" : `${formatCents(Number(plan.price_cents))} / ${plan.billing_interval === "yearly" ? "ano" : "mês"}`}
                  </p>
                </div>
                <ul className="space-y-3">
                  {usage.map((u) => (
                    <li key={u.label}>
                      <div className="mb-1 flex justify-between text-sm">
                        <span>{u.label}</span>
                        <span className="tabular text-muted">{u.used} / {u.max ?? "ilimitado"}</span>
                      </div>
                      {u.max != null && <Progress value={u.max === 0 ? 100 : (u.used / u.max) * 100} label={u.label} />}
                    </li>
                  ))}
                </ul>
                <p className="text-xs text-muted">
                  Para mudar de plano, fale com o suporte{settings.support_email ? `: ${settings.support_email}` : ""}{settings.support_phone ? ` · ${settings.support_phone}` : ""}.
                </p>
              </>
            ) : (
              <p className="text-sm text-muted">Nenhum plano atribuído.</p>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Privacidade e acesso de suporte" />
          <CardBody>
            <SupportAccess grants={(grants.data ?? []) as SupportGrant[]} maxHours={settings.max_support_access_hours} now={new Date().toISOString()} />
          </CardBody>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader title="Histórico de atividades" description="Últimas alterações nos seus dados financeiros." />
          <CardBody>
            <ActivityList rows={(activity.data ?? []) as ActivityRow[]} ownerId={session.userId} />
          </CardBody>
        </Card>
      </div>
    </>
  );
}
