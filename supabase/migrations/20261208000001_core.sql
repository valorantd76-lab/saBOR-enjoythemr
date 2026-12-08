-- =============================================================================
-- 0001 CORE: tipos, papéis/permissões, perfis, planos, assinaturas,
-- configurações da plataforma, auditoria e controle de login.
-- =============================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------------
create type public.app_role as enum ('super_admin', 'client');
create type public.user_status as enum ('active', 'suspended');
create type public.subscription_status as enum ('active', 'past_due', 'cancelled', 'suspended');
create type public.billing_interval as enum ('monthly', 'yearly');

-- ---------------------------------------------------------------------------
-- Papéis e permissões (catálogo)
-- ---------------------------------------------------------------------------
create table public.roles (
  code public.app_role primary key,
  name text not null,
  description text not null default ''
);

create table public.permissions (
  code text primary key,
  description text not null default ''
);

create table public.role_permissions (
  role public.app_role not null references public.roles(code) on delete cascade,
  permission text not null references public.permissions(code) on delete cascade,
  primary key (role, permission)
);

insert into public.roles (code, name, description) values
  ('super_admin', 'Super administrador', 'Proprietário da plataforma: gerencia clientes, planos e configurações.'),
  ('client', 'Cliente', 'Usuário final: acessa somente o próprio ambiente financeiro.');

insert into public.permissions (code, description) values
  ('admin.dashboard', 'Ver indicadores administrativos'),
  ('admin.clients.manage', 'Criar, editar, suspender e excluir clientes'),
  ('admin.plans.manage', 'Gerenciar planos e assinaturas'),
  ('admin.settings.manage', 'Alterar configurações da plataforma'),
  ('admin.audit.read', 'Consultar auditoria administrativa'),
  ('finance.own', 'Gerenciar os próprios dados financeiros');

insert into public.role_permissions (role, permission) values
  ('super_admin', 'admin.dashboard'),
  ('super_admin', 'admin.clients.manage'),
  ('super_admin', 'admin.plans.manage'),
  ('super_admin', 'admin.settings.manage'),
  ('super_admin', 'admin.audit.read'),
  ('client', 'finance.own');

-- ---------------------------------------------------------------------------
-- Perfis (1:1 com auth.users)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null default '' check (char_length(full_name) <= 120),
  phone text check (phone is null or char_length(phone) <= 30),
  role public.app_role not null default 'client' references public.roles(code),
  status public.user_status not null default 'active',
  must_change_password boolean not null default false,
  timezone text not null default 'America/Sao_Paulo',
  last_sign_in_at timestamptz,
  suspended_at timestamptz,
  suspended_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index profiles_role_idx on public.profiles(role);
create index profiles_status_idx on public.profiles(status);
create index profiles_email_idx on public.profiles(lower(email));

-- ---------------------------------------------------------------------------
-- Planos e assinaturas
-- ---------------------------------------------------------------------------
create table public.plans (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,40}$'),
  name text not null check (char_length(name) between 1 and 60),
  description text not null default '',
  price_cents bigint not null default 0 check (price_cents >= 0),
  billing_interval public.billing_interval not null default 'monthly',
  -- limites: null = ilimitado
  max_bank_accounts integer check (max_bank_accounts is null or max_bank_accounts >= 0),
  max_credit_cards integer check (max_credit_cards is null or max_credit_cards >= 0),
  max_transactions_per_month integer check (max_transactions_per_month is null or max_transactions_per_month >= 0),
  max_goals integer check (max_goals is null or max_goals >= 0),
  features text[] not null default '{}',
  is_active boolean not null default true,
  is_default boolean not null default false,
  sort_order integer not null default 0,
  -- preparado para integração futura com gateway de pagamento
  gateway_price_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index plans_single_default on public.plans(is_default) where is_default;

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  plan_id uuid not null references public.plans(id) on delete restrict,
  status public.subscription_status not null default 'active',
  started_at date not null default current_date,
  current_period_end date,
  cancelled_at timestamptz,
  notes text,
  -- campos para gateway de pagamento (não utilizados até a integração)
  gateway_provider text,
  gateway_customer_id text,
  gateway_subscription_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index subscriptions_plan_idx on public.subscriptions(plan_id);
create index subscriptions_status_idx on public.subscriptions(status);

-- ---------------------------------------------------------------------------
-- Configurações da plataforma (linha única)
-- ---------------------------------------------------------------------------
create table public.platform_settings (
  id boolean primary key default true check (id),
  platform_name text not null default 'Finanças' check (char_length(platform_name) between 1 and 60),
  logo_url text check (logo_url is null or logo_url ~ '^(https?://|/)'),
  primary_color text not null default '#6366f1' check (primary_color ~ '^#[0-9a-fA-F]{6}$'),
  support_email text,
  support_phone text,
  website_url text check (website_url is null or website_url ~ '^https?://'),
  address text,
  default_plan_id uuid references public.plans(id) on delete set null,
  max_support_access_hours integer not null default 24 check (max_support_access_hours between 1 and 168),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);

-- ---------------------------------------------------------------------------
-- Auditoria administrativa
-- ---------------------------------------------------------------------------
create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles(id) on delete set null,
  actor_email text,
  action text not null check (char_length(action) <= 80),
  target_type text,
  target_id text,
  target_label text,
  details jsonb not null default '{}'::jsonb,
  ip text,
  user_agent text,
  created_at timestamptz not null default now()
);
create index audit_logs_created_idx on public.audit_logs(created_at desc);
create index audit_logs_action_idx on public.audit_logs(action);
create index audit_logs_target_idx on public.audit_logs(target_type, target_id);

-- ---------------------------------------------------------------------------
-- Controle de tentativas de login (somente service_role acessa)
-- ---------------------------------------------------------------------------
create table public.login_attempts (
  id bigint generated always as identity primary key,
  email text not null,
  ip text,
  success boolean not null,
  created_at timestamptz not null default now()
);
create index login_attempts_email_idx on public.login_attempts(lower(email), created_at desc);
create index login_attempts_ip_idx on public.login_attempts(ip, created_at desc);

-- ---------------------------------------------------------------------------
-- Acesso de suporte (excepcional, autorizado pelo cliente, limitado e auditado)
-- ---------------------------------------------------------------------------
create table public.support_access_grants (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  reason text not null check (char_length(reason) between 3 and 500),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index support_grants_client_idx on public.support_access_grants(client_id, expires_at desc);

-- ---------------------------------------------------------------------------
-- Funções auxiliares de segurança (SECURITY DEFINER, search_path fixo)
-- ---------------------------------------------------------------------------
create or replace function public.is_super_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'super_admin' and p.status = 'active'
  );
$$;

-- Cliente ativo: perfil ativo, papel cliente e assinatura não suspensa.
create or replace function public.is_active_client()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    left join public.subscriptions s on s.user_id = p.id
    where p.id = auth.uid()
      and p.role = 'client'
      and p.status = 'active'
      and coalesce(s.status, 'active') <> 'suspended'
  );
$$;

create or replace function public.has_support_access(p_owner uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_super_admin() and exists (
    select 1 from public.support_access_grants g
    where g.client_id = p_owner and g.revoked_at is null and g.expires_at > now()
  );
$$;

create or replace function public.app_today()
returns date language sql stable security definer set search_path = public as $$
  select (now() at time zone coalesce(
    (select p.timezone from public.profiles p where p.id = auth.uid()),
    'America/Sao_Paulo'))::date;
$$;

create or replace function public.has_permission(p_permission text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    join public.role_permissions rp on rp.role = p.role
    where p.id = auth.uid() and p.status = 'active' and rp.permission = p_permission
  );
$$;

-- Limites efetivos do plano de um usuário (plano da assinatura ativa ou plano padrão).
create or replace function public.effective_plan(p_user uuid)
returns public.plans language sql stable security definer set search_path = public as $$
  select pl.* from public.plans pl
  where pl.id = coalesce(
    (select s.plan_id from public.subscriptions s
      where s.user_id = p_user and s.status in ('active', 'past_due')),
    (select ps.default_plan_id from public.platform_settings ps where ps.id),
    (select p2.id from public.plans p2 where p2.is_default limit 1)
  );
$$;

-- updated_at automático
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();
create trigger plans_touch before update on public.plans
  for each row execute function public.touch_updated_at();
create trigger subscriptions_touch before update on public.subscriptions
  for each row execute function public.touch_updated_at();
create trigger platform_settings_touch before update on public.platform_settings
  for each row execute function public.touch_updated_at();

-- Protege colunas sensíveis do perfil: papel nunca é alterado por usuários da API;
-- status/flags somente pelo super admin (e nunca em si mesmo).
create or replace function public.protect_profile_columns()
returns trigger language plpgsql as $$
declare
  privileged boolean := current_user in ('postgres', 'supabase_admin', 'service_role');
begin
  if privileged then
    return new;
  end if;
  if new.id is distinct from old.id or new.email is distinct from old.email
     or new.created_at is distinct from old.created_at
     or new.last_sign_in_at is distinct from old.last_sign_in_at then
    raise exception 'Campo protegido do perfil não pode ser alterado' using errcode = '42501';
  end if;
  if new.role is distinct from old.role then
    raise exception 'Permissão negada: papel não pode ser alterado' using errcode = '42501';
  end if;
  if new.status is distinct from old.status
     or new.suspended_at is distinct from old.suspended_at
     or new.suspended_reason is distinct from old.suspended_reason then
    if not public.is_super_admin() or old.id = auth.uid() or old.role = 'super_admin' then
      raise exception 'Permissão negada: status da conta' using errcode = '42501';
    end if;
  end if;
  if new.must_change_password is distinct from old.must_change_password then
    -- o próprio usuário só pode desligar a flag (após trocar a senha)
    if old.id = auth.uid() then
      if new.must_change_password then
        raise exception 'Permissão negada' using errcode = '42501';
      end if;
    elsif not public.is_super_admin() then
      raise exception 'Permissão negada' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

create trigger profiles_protect before update on public.profiles
  for each row execute function public.protect_profile_columns();

-- Valida duração máxima de concessão de acesso de suporte
create or replace function public.validate_support_grant()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  max_hours integer;
begin
  select coalesce(max_support_access_hours, 24) into max_hours from public.platform_settings where id;
  max_hours := coalesce(max_hours, 24);
  if tg_op = 'INSERT' then
    if new.expires_at <= now() or new.expires_at > now() + make_interval(hours => max_hours) then
      raise exception 'Prazo de acesso de suporte inválido (máximo % horas)', max_hours using errcode = '22023';
    end if;
  elsif tg_op = 'UPDATE' then
    -- somente revogação é permitida
    if new.client_id <> old.client_id or new.reason <> old.reason
       or new.expires_at <> old.expires_at or new.created_at <> old.created_at
       or (old.revoked_at is not null) then
      raise exception 'Somente a revogação do acesso é permitida' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

create trigger support_grants_validate before insert or update on public.support_access_grants
  for each row execute function public.validate_support_grant();

-- ---------------------------------------------------------------------------
-- Dados de configuração iniciais (planos e configurações padrão)
-- ---------------------------------------------------------------------------
insert into public.plans (slug, name, description, price_cents, billing_interval,
  max_bank_accounts, max_credit_cards, max_transactions_per_month, max_goals, features, is_default, sort_order)
values
  ('gratuito', 'Gratuito', 'Para começar a organizar as finanças.', 0, 'monthly', 2, 1, 100, 2,
    array['Dashboard financeiro', 'Receitas e despesas', 'Relatórios básicos'], true, 1),
  ('basico', 'Básico', 'Controle completo para uso pessoal.', 1990, 'monthly', 5, 3, 1000, 10,
    array['Tudo do Gratuito', 'Cartões de crédito', 'Orçamentos e metas', 'Exportação PDF/Excel/CSV'], false, 2),
  ('profissional', 'Profissional', 'Para quem precisa de mais contas e volume.', 4990, 'monthly', 20, 10, 10000, 50,
    array['Tudo do Básico', 'Contas a pagar e receber recorrentes', 'Anexos'], false, 3),
  ('empresarial', 'Empresarial', 'Sem limites para operações maiores.', 14990, 'monthly', null, null, null, null,
    array['Tudo do Profissional', 'Limites ilimitados', 'Suporte prioritário'], false, 4);

insert into public.platform_settings (id, platform_name, default_plan_id)
select true, 'Finanças', id from public.plans where slug = 'gratuito';
