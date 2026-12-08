-- =============================================================================
-- 0002 FINANCE: tabelas financeiras. Todos os valores monetários em centavos
-- (bigint). Toda linha possui owner_id; chaves estrangeiras compostas
-- (id, owner_id) garantem que um registro só referencie dados do mesmo dono.
-- =============================================================================

create type public.transaction_type as enum ('income', 'expense');
create type public.transaction_status as enum ('paid', 'pending');
create type public.bank_account_type as enum ('checking', 'savings', 'investment', 'wallet', 'other');
create type public.payment_method as enum ('cash', 'pix', 'debit_card', 'credit_card', 'bank_transfer', 'boleto', 'other');
create type public.bill_kind as enum ('payable', 'receivable');
create type public.bill_status as enum ('pending', 'paid', 'cancelled');
create type public.recurrence_freq as enum ('none', 'weekly', 'monthly', 'yearly');

-- ---------------------------------------------------------------------------
-- Contas bancárias
-- ---------------------------------------------------------------------------
create table public.bank_accounts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  bank text check (bank is null or char_length(bank) <= 80),
  type public.bank_account_type not null default 'checking',
  initial_balance_cents bigint not null default 0,
  color text not null default '#6366f1' check (color ~ '^#[0-9a-fA-F]{6}$'),
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, owner_id)
);
create index bank_accounts_owner_idx on public.bank_accounts(owner_id);

-- ---------------------------------------------------------------------------
-- Categorias
-- ---------------------------------------------------------------------------
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  type public.transaction_type not null,
  color text not null default '#64748b' check (color ~ '^#[0-9a-fA-F]{6}$'),
  icon text check (icon is null or char_length(icon) <= 40),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, owner_id)
);
create unique index categories_unique_name on public.categories(owner_id, type, lower(btrim(name)));

-- ---------------------------------------------------------------------------
-- Cartões de crédito
-- ---------------------------------------------------------------------------
create table public.credit_cards (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  brand text check (brand is null or char_length(brand) <= 40),
  last_digits text check (last_digits is null or last_digits ~ '^[0-9]{4}$'),
  limit_cents bigint not null check (limit_cents >= 0),
  closing_day smallint not null check (closing_day between 1 and 31),
  due_day smallint not null check (due_day between 1 and 31),
  color text not null default '#0f172a' check (color ~ '^#[0-9a-fA-F]{6}$'),
  default_account_id uuid,
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, owner_id),
  foreign key (default_account_id, owner_id) references public.bank_accounts(id, owner_id)
    on delete set null (default_account_id)
);
create index credit_cards_owner_idx on public.credit_cards(owner_id);

-- Faturas: uma por cartão e mês de referência (mês do fechamento)
create table public.card_invoices (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  card_id uuid not null,
  reference_month date not null check (extract(day from reference_month) = 1),
  closing_date date not null,
  due_date date not null,
  created_at timestamptz not null default now(),
  unique (id, owner_id),
  unique (card_id, reference_month),
  foreign key (card_id, owner_id) references public.credit_cards(id, owner_id) on delete cascade
);
create index card_invoices_owner_idx on public.card_invoices(owner_id, due_date);

-- Compras no cartão (à vista ou parceladas). As parcelas são lançamentos (transactions).
create table public.card_purchases (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  card_id uuid not null,
  description text not null check (char_length(btrim(description)) between 1 and 140),
  total_amount_cents bigint not null check (total_amount_cents > 0),
  installments smallint not null default 1 check (installments between 1 and 48),
  purchase_date date not null,
  category_id uuid,
  notes text check (notes is null or char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, owner_id),
  foreign key (card_id, owner_id) references public.credit_cards(id, owner_id) on delete cascade,
  foreign key (category_id, owner_id) references public.categories(id, owner_id) on delete set null (category_id)
);
create index card_purchases_card_idx on public.card_purchases(card_id, purchase_date);

-- ---------------------------------------------------------------------------
-- Contas a pagar / receber
-- ---------------------------------------------------------------------------
create table public.bills (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  kind public.bill_kind not null,
  description text not null check (char_length(btrim(description)) between 1 and 140),
  amount_cents bigint not null check (amount_cents > 0),
  due_date date not null,
  category_id uuid,
  account_id uuid,
  status public.bill_status not null default 'pending',
  paid_at date,
  paid_amount_cents bigint check (paid_amount_cents is null or paid_amount_cents > 0),
  transaction_id uuid,
  recurrence public.recurrence_freq not null default 'none',
  recurrence_end_date date,
  series_id uuid not null default gen_random_uuid(),
  series_index integer not null default 0,
  reminder_days_before smallint not null default 3 check (reminder_days_before between 0 and 60),
  notes text check (notes is null or char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, owner_id),
  unique (series_id, series_index),
  foreign key (category_id, owner_id) references public.categories(id, owner_id) on delete set null (category_id),
  foreign key (account_id, owner_id) references public.bank_accounts(id, owner_id) on delete set null (account_id),
  check ((status = 'paid') = (paid_at is not null and paid_amount_cents is not null)),
  check (recurrence_end_date is null or recurrence_end_date >= due_date)
);
create index bills_owner_due_idx on public.bills(owner_id, status, due_date);

-- ---------------------------------------------------------------------------
-- Lançamentos (receitas e despesas)
-- ---------------------------------------------------------------------------
create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  type public.transaction_type not null,
  description text not null check (char_length(btrim(description)) between 1 and 140),
  amount_cents bigint not null check (amount_cents > 0),
  date date not null,
  category_id uuid,
  account_id uuid,
  card_id uuid,
  invoice_id uuid,
  purchase_id uuid,
  installment_number smallint,
  installment_total smallint,
  bill_id uuid,
  status public.transaction_status not null default 'paid',
  payment_method public.payment_method,
  notes text check (notes is null or char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, owner_id),
  foreign key (category_id, owner_id) references public.categories(id, owner_id) on delete set null (category_id),
  foreign key (account_id, owner_id) references public.bank_accounts(id, owner_id) on delete no action,
  foreign key (card_id, owner_id) references public.credit_cards(id, owner_id) on delete cascade,
  foreign key (invoice_id, owner_id) references public.card_invoices(id, owner_id) on delete no action,
  foreign key (purchase_id, owner_id) references public.card_purchases(id, owner_id) on delete cascade,
  foreign key (bill_id, owner_id) references public.bills(id, owner_id) on delete set null (bill_id),
  -- exatamente uma origem: conta bancária OU cartão
  check ((account_id is null) <> (card_id is null)),
  -- lançamentos de cartão: sempre despesa, com fatura e compra
  check (card_id is null or (type = 'expense' and invoice_id is not null and purchase_id is not null)),
  check (card_id is not null or (invoice_id is null and purchase_id is null)),
  check ((installment_number is null) = (installment_total is null)),
  check (installment_number is null or installment_number between 1 and installment_total)
);
create index transactions_owner_date_idx on public.transactions(owner_id, date desc);
create index transactions_account_idx on public.transactions(account_id) where account_id is not null;
create index transactions_card_idx on public.transactions(card_id) where card_id is not null;
create index transactions_invoice_idx on public.transactions(invoice_id) where invoice_id is not null;
create index transactions_purchase_idx on public.transactions(purchase_id) where purchase_id is not null;
create index transactions_category_idx on public.transactions(category_id);
create index transactions_bill_idx on public.transactions(bill_id) where bill_id is not null;

alter table public.bills
  add foreign key (transaction_id, owner_id) references public.transactions(id, owner_id)
    on delete set null (transaction_id);

-- Anexos de lançamentos (arquivos no Supabase Storage, bucket privado "attachments")
create table public.transaction_attachments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  transaction_id uuid not null,
  storage_path text not null unique,
  file_name text not null check (char_length(file_name) between 1 and 200),
  mime_type text not null,
  size_bytes integer not null check (size_bytes > 0 and size_bytes <= 10485760),
  created_at timestamptz not null default now(),
  foreign key (transaction_id, owner_id) references public.transactions(id, owner_id) on delete cascade,
  check (split_part(storage_path, '/', 1) = owner_id::text)
);
create index attachments_tx_idx on public.transaction_attachments(transaction_id);

-- ---------------------------------------------------------------------------
-- Pagamentos de fatura (saída de caixa da conta; NÃO é despesa — a despesa já
-- foi registrada nas compras do cartão; assim não há duplicidade)
-- ---------------------------------------------------------------------------
create table public.invoice_payments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  invoice_id uuid not null,
  card_id uuid not null,
  account_id uuid not null,
  amount_cents bigint not null check (amount_cents > 0),
  payment_date date not null,
  notes text check (notes is null or char_length(notes) <= 500),
  created_at timestamptz not null default now(),
  foreign key (invoice_id, owner_id) references public.card_invoices(id, owner_id) on delete cascade,
  foreign key (card_id, owner_id) references public.credit_cards(id, owner_id) on delete cascade,
  foreign key (account_id, owner_id) references public.bank_accounts(id, owner_id) on delete no action
);
create index invoice_payments_invoice_idx on public.invoice_payments(invoice_id);
create index invoice_payments_account_idx on public.invoice_payments(account_id);

-- ---------------------------------------------------------------------------
-- Transferências entre contas (não são receita nem despesa)
-- ---------------------------------------------------------------------------
create table public.transfers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  from_account_id uuid not null,
  to_account_id uuid not null,
  amount_cents bigint not null check (amount_cents > 0),
  date date not null,
  description text check (description is null or char_length(description) <= 140),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (from_account_id <> to_account_id),
  foreign key (from_account_id, owner_id) references public.bank_accounts(id, owner_id) on delete no action,
  foreign key (to_account_id, owner_id) references public.bank_accounts(id, owner_id) on delete no action
);
create index transfers_owner_date_idx on public.transfers(owner_id, date desc);
create index transfers_from_idx on public.transfers(from_account_id);
create index transfers_to_idx on public.transfers(to_account_id);

-- ---------------------------------------------------------------------------
-- Orçamentos (por categoria ou geral quando category_id é nulo)
-- ---------------------------------------------------------------------------
create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  category_id uuid,
  month date not null check (extract(day from month) = 1),
  amount_cents bigint not null check (amount_cents > 0),
  alert_threshold smallint not null default 80 check (alert_threshold between 1 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (category_id, owner_id) references public.categories(id, owner_id) on delete cascade
);
create unique index budgets_unique on public.budgets(owner_id, month, category_id) nulls not distinct;

-- ---------------------------------------------------------------------------
-- Metas financeiras
-- ---------------------------------------------------------------------------
create table public.goals (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  target_cents bigint not null check (target_cents > 0),
  deadline date,
  color text not null default '#10b981' check (color ~ '^#[0-9a-fA-F]{6}$'),
  notes text check (notes is null or char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, owner_id)
);
create index goals_owner_idx on public.goals(owner_id);

create table public.goal_contributions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  goal_id uuid not null,
  amount_cents bigint not null check (amount_cents <> 0),
  date date not null,
  notes text check (notes is null or char_length(notes) <= 300),
  created_at timestamptz not null default now(),
  foreign key (goal_id, owner_id) references public.goals(id, owner_id) on delete cascade
);
create index goal_contrib_goal_idx on public.goal_contributions(goal_id);

-- ---------------------------------------------------------------------------
-- Histórico de operações financeiras (gravado por gatilhos)
-- ---------------------------------------------------------------------------
create table public.activity_logs (
  id bigint generated always as identity primary key,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  actor_id uuid,
  entity text not null,
  entity_id uuid,
  action text not null check (action in ('insert', 'update', 'delete')),
  summary jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index activity_logs_owner_idx on public.activity_logs(owner_id, created_at desc);

-- updated_at
create trigger bank_accounts_touch before update on public.bank_accounts for each row execute function public.touch_updated_at();
create trigger categories_touch before update on public.categories for each row execute function public.touch_updated_at();
create trigger credit_cards_touch before update on public.credit_cards for each row execute function public.touch_updated_at();
create trigger card_purchases_touch before update on public.card_purchases for each row execute function public.touch_updated_at();
create trigger bills_touch before update on public.bills for each row execute function public.touch_updated_at();
create trigger transactions_touch before update on public.transactions for each row execute function public.touch_updated_at();
create trigger transfers_touch before update on public.transfers for each row execute function public.touch_updated_at();
create trigger budgets_touch before update on public.budgets for each row execute function public.touch_updated_at();
create trigger goals_touch before update on public.goals for each row execute function public.touch_updated_at();
