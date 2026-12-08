-- =============================================================================
-- 0004 SECURITY: Row Level Security, privilégios e gatilhos de segurança.
-- Princípios:
--   * anon não acessa nenhuma tabela (exceto configurações públicas da marca).
--   * cliente só lê/escreve linhas com owner_id = auth.uid() e conta ativa.
--   * super admin NÃO tem acesso aos dados financeiros dos clientes, exceto
--     leitura temporária autorizada pelo próprio cliente (support_access_grants).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Privilégios base
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
grant select on public.platform_settings to anon;

-- Funções utilitárias internas não devem ser chamadas por anon
revoke execute on all functions in schema public from anon;
grant execute on function public.is_super_admin() to anon;
grant execute on function public.app_today() to anon;

-- Tabelas que só o backend (service_role) manipula
revoke all on public.login_attempts from authenticated;

-- Perfis: o usuário só pode editar nome, telefone, fuso e a flag de troca de senha.
-- (o super admin altera status via colunas adicionais, validadas por gatilho)
revoke insert, update, delete on public.profiles from authenticated;
grant update (full_name, phone, timezone, must_change_password, status, suspended_at, suspended_reason)
  on public.profiles to authenticated;

-- Catálogo de papéis/permissões: somente leitura
revoke insert, update, delete on public.roles, public.permissions, public.role_permissions from authenticated;

-- Auditoria e histórico: sem update/delete via API (imutáveis)
revoke update, delete on public.audit_logs from authenticated;
revoke insert, update, delete on public.activity_logs from authenticated;

-- ---------------------------------------------------------------------------
-- RLS: tabelas de plataforma
-- ---------------------------------------------------------------------------
alter table public.roles enable row level security;
alter table public.permissions enable row level security;
alter table public.role_permissions enable row level security;
create policy roles_read on public.roles for select to authenticated using (true);
create policy permissions_read on public.permissions for select to authenticated using (true);
create policy role_permissions_read on public.role_permissions for select to authenticated using (true);

alter table public.profiles enable row level security;
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.is_super_admin());
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy profiles_update_admin on public.profiles for update to authenticated
  using (public.is_super_admin() and role = 'client') with check (public.is_super_admin() and role = 'client');

alter table public.plans enable row level security;
create policy plans_read on public.plans for select to authenticated
  using (is_active or public.is_super_admin()
    or id = (select s.plan_id from public.subscriptions s where s.user_id = (select auth.uid())));
create policy plans_admin_write on public.plans for all to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());

alter table public.subscriptions enable row level security;
create policy subscriptions_read on public.subscriptions for select to authenticated
  using (user_id = (select auth.uid()) or public.is_super_admin());
create policy subscriptions_admin_write on public.subscriptions for all to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());

alter table public.platform_settings enable row level security;
create policy platform_settings_read on public.platform_settings for select to anon, authenticated using (true);
create policy platform_settings_admin_update on public.platform_settings for update to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());

alter table public.audit_logs enable row level security;
create policy audit_logs_admin_read on public.audit_logs for select to authenticated
  using (public.is_super_admin());
create policy audit_logs_admin_insert on public.audit_logs for insert to authenticated
  with check (public.is_super_admin() and actor_id = (select auth.uid()));

alter table public.login_attempts enable row level security;
-- sem políticas: acessível apenas pelo service_role (backend)

alter table public.support_access_grants enable row level security;
create policy support_grants_client_select on public.support_access_grants for select to authenticated
  using (client_id = (select auth.uid()) or public.is_super_admin());
create policy support_grants_client_insert on public.support_access_grants for insert to authenticated
  with check (client_id = (select auth.uid()) and public.is_active_client());
create policy support_grants_client_revoke on public.support_access_grants for update to authenticated
  using (client_id = (select auth.uid())) with check (client_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- RLS: tabelas financeiras (mesmo padrão para todas)
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'bank_accounts', 'categories', 'credit_cards', 'card_invoices', 'card_purchases', 'bills',
    'transactions', 'transaction_attachments', 'invoice_payments', 'transfers', 'budgets',
    'goals', 'goal_contributions'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format($p$create policy %I on public.%I for select to authenticated
      using (owner_id = (select auth.uid()) and public.is_active_client())$p$, t || '_owner_select', t);
    execute format($p$create policy %I on public.%I for insert to authenticated
      with check (owner_id = (select auth.uid()) and public.is_active_client())$p$, t || '_owner_insert', t);
    execute format($p$create policy %I on public.%I for update to authenticated
      using (owner_id = (select auth.uid()) and public.is_active_client())
      with check (owner_id = (select auth.uid()) and public.is_active_client())$p$, t || '_owner_update', t);
    execute format($p$create policy %I on public.%I for delete to authenticated
      using (owner_id = (select auth.uid()) and public.is_active_client())$p$, t || '_owner_delete', t);
    -- leitura excepcional autorizada pelo cliente (suporte), sempre temporária
    execute format($p$create policy %I on public.%I for select to authenticated
      using (public.has_support_access(owner_id))$p$, t || '_support_read', t);
  end loop;
end $$;

alter table public.activity_logs enable row level security;
create policy activity_logs_owner_read on public.activity_logs for select to authenticated
  using (owner_id = (select auth.uid()) and public.is_active_client());
create policy activity_logs_support_read on public.activity_logs for select to authenticated
  using (public.has_support_access(owner_id));

-- ---------------------------------------------------------------------------
-- Novo usuário: cria perfil, categorias padrão e assinatura no plano padrão
-- ---------------------------------------------------------------------------
create or replace function public.seed_default_categories(p_owner uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.categories (owner_id, name, type, color, icon) values
    (p_owner, 'Alimentação', 'expense', '#f97316', 'utensils'),
    (p_owner, 'Moradia', 'expense', '#8b5cf6', 'home'),
    (p_owner, 'Transporte', 'expense', '#0ea5e9', 'car'),
    (p_owner, 'Internet', 'expense', '#06b6d4', 'wifi'),
    (p_owner, 'Saúde', 'expense', '#ef4444', 'heart-pulse'),
    (p_owner, 'Educação', 'expense', '#6366f1', 'graduation-cap'),
    (p_owner, 'Lazer', 'expense', '#ec4899', 'party-popper'),
    (p_owner, 'Assinaturas', 'expense', '#a855f7', 'repeat'),
    (p_owner, 'Outros', 'expense', '#64748b', 'circle-ellipsis'),
    (p_owner, 'Salário', 'income', '#10b981', 'briefcase'),
    (p_owner, 'Vendas', 'income', '#22c55e', 'shopping-bag'),
    (p_owner, 'Serviços', 'income', '#14b8a6', 'wrench'),
    (p_owner, 'Investimentos', 'income', '#84cc16', 'trending-up'),
    (p_owner, 'Outros', 'income', '#64748b', 'circle-ellipsis')
  on conflict do nothing;
end $$;
revoke execute on function public.seed_default_categories(uuid) from public, anon, authenticated;

create or replace function public.handle_new_auth_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_plan uuid;
begin
  insert into public.profiles (id, email, full_name, must_change_password)
  values (new.id, new.email,
    coalesce(nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1)),
    coalesce((new.raw_app_meta_data ->> 'must_change_password')::boolean, false))
  on conflict (id) do nothing;

  perform public.seed_default_categories(new.id);

  select coalesce(
    (select id from public.plans where id = nullif(new.raw_app_meta_data ->> 'plan_id', '')::uuid and is_active),
    (select default_plan_id from public.platform_settings where id),
    (select id from public.plans where is_default limit 1)) into v_plan;
  if v_plan is not null then
    insert into public.subscriptions (user_id, plan_id) values (new.id, v_plan) on conflict (user_id) do nothing;
  end if;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_auth_user();

create or replace function public.handle_auth_user_updated()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.last_sign_in_at is distinct from old.last_sign_in_at
     or new.email is distinct from old.email then
    update public.profiles set last_sign_in_at = new.last_sign_in_at, email = new.email where id = new.id;
  end if;
  return new;
end $$;

create trigger on_auth_user_updated after update on auth.users
  for each row execute function public.handle_auth_user_updated();

-- Promoção do primeiro SUPER ADMIN. Executável apenas pelo service_role/postgres
-- (script de configuração inicial ou SQL Editor do Supabase). Recusa se já
-- existir outro super admin, a menos que p_force seja verdadeiro.
create or replace function public.promote_to_super_admin(p_email text, p_force boolean default false)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
begin
  select id into v_id from public.profiles where lower(email) = lower(btrim(p_email));
  if v_id is null then
    raise exception 'Usuário % não encontrado em profiles', p_email using errcode = 'P0002';
  end if;
  if not p_force and exists (select 1 from public.profiles where role = 'super_admin' and id <> v_id) then
    raise exception 'Já existe um super admin. Use p_force => true para promover outro.' using errcode = '42501';
  end if;
  update public.profiles set role = 'super_admin', status = 'active', must_change_password = false
  where id = v_id;
  -- o administrador não possui ambiente financeiro próprio
  delete from public.subscriptions where user_id = v_id;
  delete from public.categories where owner_id = v_id
    and not exists (select 1 from public.transactions t where t.category_id = categories.id);
  insert into public.audit_logs (actor_id, actor_email, action, target_type, target_id, target_label, details)
  values (null, 'sistema', 'admin.promoted', 'profile', v_id::text, p_email, jsonb_build_object('force', p_force));
  return v_id;
end $$;
revoke execute on function public.promote_to_super_admin(text, boolean) from public, anon, authenticated;
grant execute on function public.promote_to_super_admin(text, boolean) to service_role;

-- ---------------------------------------------------------------------------
-- Limites do plano (aplicados no banco)
-- ---------------------------------------------------------------------------
create or replace function public.enforce_plan_limits()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_plan public.plans;
  v_count bigint;
  v_limit integer;
  v_label text;
begin
  v_plan := public.effective_plan(new.owner_id);
  if v_plan.id is null then
    return new;
  end if;
  if tg_table_name = 'bank_accounts' then
    v_limit := v_plan.max_bank_accounts; v_label := 'contas bancárias';
    select count(*) into v_count from public.bank_accounts where owner_id = new.owner_id;
  elsif tg_table_name = 'credit_cards' then
    v_limit := v_plan.max_credit_cards; v_label := 'cartões de crédito';
    select count(*) into v_count from public.credit_cards where owner_id = new.owner_id;
  elsif tg_table_name = 'goals' then
    v_limit := v_plan.max_goals; v_label := 'metas';
    select count(*) into v_count from public.goals where owner_id = new.owner_id;
  elsif tg_table_name = 'transactions' then
    -- parcelas adicionais de uma mesma compra não contam como novos lançamentos
    if coalesce(new.installment_number, 1) > 1 then
      return new;
    end if;
    v_limit := v_plan.max_transactions_per_month; v_label := 'lançamentos neste mês';
    select count(*) into v_count from public.transactions
    where owner_id = new.owner_id and coalesce(installment_number, 1) = 1
      and created_at >= date_trunc('month', now());
  end if;
  if v_limit is not null and v_count >= v_limit then
    raise exception 'Limite do plano % atingido: % (máximo %)', v_plan.name, v_label, v_limit
      using errcode = 'P0001', hint = 'plan_limit';
  end if;
  return new;
end $$;

create trigger bank_accounts_plan_limit before insert on public.bank_accounts
  for each row execute function public.enforce_plan_limits();
create trigger credit_cards_plan_limit before insert on public.credit_cards
  for each row execute function public.enforce_plan_limits();
create trigger goals_plan_limit before insert on public.goals
  for each row execute function public.enforce_plan_limits();
create trigger transactions_plan_limit before insert on public.transactions
  for each row execute function public.enforce_plan_limits();

-- ---------------------------------------------------------------------------
-- Histórico de operações financeiras
-- ---------------------------------------------------------------------------
create or replace function public.log_activity()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  r jsonb;
  v_summary jsonb;
begin
  r := to_jsonb(coalesce(new, old));
  -- parcelas de cartão geradas automaticamente: o registro fica na compra
  if tg_table_name = 'transactions' and r ->> 'card_id' is not null then
    return coalesce(new, old);
  end if;
  -- exclusão em cascata do dono: não há o que registrar
  if not exists (select 1 from public.profiles where id = (r ->> 'owner_id')::uuid) then
    return coalesce(new, old);
  end if;
  v_summary := jsonb_strip_nulls(jsonb_build_object(
    'description', coalesce(r ->> 'description', r ->> 'name'),
    'amount_cents', coalesce(r -> 'amount_cents', r -> 'total_amount_cents', r -> 'target_cents'),
    'date', coalesce(r ->> 'date', r ->> 'due_date', r ->> 'payment_date', r ->> 'purchase_date'),
    'status', r ->> 'status',
    'type', coalesce(r ->> 'type', r ->> 'kind')));
  if tg_op = 'UPDATE' then
    v_summary := v_summary || jsonb_build_object('changed', (
      select coalesce(jsonb_agg(n.key), '[]'::jsonb) from jsonb_each(to_jsonb(new)) n
      where n.key not in ('updated_at') and n.value is distinct from (to_jsonb(old) -> n.key)));
    if v_summary -> 'changed' = '[]'::jsonb then
      return new;
    end if;
  end if;
  insert into public.activity_logs (owner_id, actor_id, entity, entity_id, action, summary)
  values ((r ->> 'owner_id')::uuid, auth.uid(), tg_table_name, (r ->> 'id')::uuid, lower(tg_op), v_summary);
  return coalesce(new, old);
end $$;

do $$
declare
  t text;
begin
  foreach t in array array['transactions', 'bank_accounts', 'credit_cards', 'card_purchases', 'bills', 'invoice_payments',
    'transfers', 'budgets', 'goals', 'goal_contributions'] loop
    execute format('create trigger %I after insert or update or delete on public.%I
      for each row execute function public.log_activity()', t || '_activity', t);
  end loop;
end $$;
