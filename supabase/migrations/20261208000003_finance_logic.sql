-- =============================================================================
-- 0003 FINANCE LOGIC: regras de integridade, cartões/faturas/parcelas,
-- contas a pagar/receber, visões de saldo e funções de relatório.
-- Todas as funções de negócio são SECURITY INVOKER: o RLS continua valendo.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Controle de operações internas: certas colunas/tabelas só podem ser
-- alteradas pelas funções de negócio (garante consistência, sem duplicidade).
-- ---------------------------------------------------------------------------
create or replace function public._internal_on() returns void language sql as $$
  select set_config('app.internal', 'on', true);
$$;
create or replace function public._internal_off() returns void language sql as $$
  select set_config('app.internal', '', true);
$$;
create or replace function public._is_internal() returns boolean language sql stable as $$
  select coalesce(current_setting('app.internal', true), '') = 'on'
      or current_user in ('postgres', 'supabase_admin');
$$;
-- Observação: set_config(..., true) vale somente dentro da transação atual. Como cada
-- requisição da API é uma transação isolada, chamar estas funções diretamente não
-- concede nada a um usuário; elas só têm efeito dentro das funções de negócio.
revoke execute on function public._internal_on() from public, anon;
revoke execute on function public._internal_off() from public, anon;

create or replace function public.guard_transactions()
returns trigger language plpgsql as $$
begin
  if public._is_internal() then
    return coalesce(new, old);
  end if;
  if tg_op = 'INSERT' then
    if new.card_id is not null or new.invoice_id is not null or new.purchase_id is not null
       or new.bill_id is not null or new.installment_number is not null then
      raise exception 'Use as operações de cartão ou de contas a pagar/receber para este lançamento'
        using errcode = '42501';
    end if;
    return new;
  elsif tg_op = 'UPDATE' then
    if new.owner_id is distinct from old.owner_id then
      raise exception 'Proprietário não pode ser alterado' using errcode = '42501';
    end if;
    if new.card_id is distinct from old.card_id or new.invoice_id is distinct from old.invoice_id
       or new.purchase_id is distinct from old.purchase_id or new.bill_id is distinct from old.bill_id
       or new.installment_number is distinct from old.installment_number
       or new.installment_total is distinct from old.installment_total then
      raise exception 'Vínculos do lançamento não podem ser alterados diretamente' using errcode = '42501';
    end if;
    if (old.card_id is not null or old.bill_id is not null) and (
         new.amount_cents is distinct from old.amount_cents or new.type is distinct from old.type
         or new.date is distinct from old.date or new.status is distinct from old.status
         or new.account_id is distinct from old.account_id) then
      raise exception 'Este lançamento é controlado pela compra no cartão ou pela conta a pagar/receber'
        using errcode = '42501';
    end if;
    return new;
  else
    if old.card_id is not null then
      raise exception 'Exclua a compra no cartão para remover suas parcelas' using errcode = '42501';
    end if;
    if old.bill_id is not null then
      raise exception 'Estorne o pagamento na conta a pagar/receber' using errcode = '42501';
    end if;
    return old;
  end if;
end $$;
create trigger transactions_guard before insert or update or delete on public.transactions
  for each row execute function public.guard_transactions();

create or replace function public.guard_internal_only()
returns trigger language plpgsql as $$
begin
  if public._is_internal() then
    return coalesce(new, old);
  end if;
  raise exception 'Operação permitida somente pelas funções do sistema (%)', tg_table_name
    using errcode = '42501';
end $$;
create trigger card_invoices_guard before insert or update or delete on public.card_invoices
  for each row execute function public.guard_internal_only();
create trigger card_purchases_guard before insert or update or delete on public.card_purchases
  for each row execute function public.guard_internal_only();
create trigger invoice_payments_guard before insert or update on public.invoice_payments
  for each row execute function public.guard_internal_only();

create or replace function public.guard_bills()
returns trigger language plpgsql as $$
begin
  if public._is_internal() then
    return coalesce(new, old);
  end if;
  if tg_op = 'INSERT' then
    if new.status <> 'pending' or new.transaction_id is not null or new.paid_at is not null
       or new.series_index <> 0 then
      raise exception 'Contas devem ser criadas como pendentes' using errcode = '42501';
    end if;
    return new;
  elsif tg_op = 'UPDATE' then
    if new.status is distinct from old.status or new.transaction_id is distinct from old.transaction_id
       or new.paid_at is distinct from old.paid_at or new.paid_amount_cents is distinct from old.paid_amount_cents
       or new.series_id is distinct from old.series_id or new.series_index is distinct from old.series_index
       or new.owner_id is distinct from old.owner_id then
      raise exception 'Use as ações de pagar, estornar ou cancelar' using errcode = '42501';
    end if;
    if old.status = 'paid' and (new.amount_cents is distinct from old.amount_cents
        or new.kind is distinct from old.kind) then
      raise exception 'Estorne o pagamento antes de alterar valor ou tipo' using errcode = '42501';
    end if;
    return new;
  else
    if old.status = 'paid' then
      raise exception 'Estorne o pagamento antes de excluir a conta' using errcode = '42501';
    end if;
    return old;
  end if;
end $$;
create trigger bills_guard before insert or update or delete on public.bills
  for each row execute function public.guard_bills();

-- Categoria do lançamento deve ser do mesmo tipo (receita/despesa)
create or replace function public.check_category_type()
returns trigger language plpgsql as $$
declare
  v_type public.transaction_type;
  v_expected public.transaction_type;
begin
  if new.category_id is null then
    return new;
  end if;
  select type into v_type from public.categories where id = new.category_id;
  if tg_table_name = 'bills' then
    v_expected := case when new.kind = 'receivable' then 'income' else 'expense' end;
  elsif tg_table_name in ('card_purchases', 'budgets') then
    v_expected := 'expense';
  else
    v_expected := new.type;
  end if;
  if v_type is distinct from v_expected then
    raise exception 'Categoria incompatível com o tipo do lançamento' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger transactions_category_type before insert or update of category_id, type on public.transactions
  for each row execute function public.check_category_type();
create trigger bills_category_type before insert or update of category_id, kind on public.bills
  for each row execute function public.check_category_type();
create trigger card_purchases_category_type before insert or update of category_id on public.card_purchases
  for each row execute function public.check_category_type();
create trigger budgets_category_type before insert or update of category_id on public.budgets
  for each row execute function public.check_category_type();

-- Categoria com histórico não pode ter o tipo alterado
create or replace function public.guard_category_type_change()
returns trigger language plpgsql as $$
begin
  if new.type is distinct from old.type and (
      exists (select 1 from public.transactions where category_id = old.id)
      or exists (select 1 from public.bills where category_id = old.id)
      or exists (select 1 from public.card_purchases where category_id = old.id)) then
    raise exception 'Categoria com histórico não pode mudar de tipo; crie uma nova categoria'
      using errcode = '22023';
  end if;
  return new;
end $$;
create trigger categories_type_guard before update of type on public.categories
  for each row execute function public.guard_category_type_change();

-- ---------------------------------------------------------------------------
-- Datas de fatura
-- Regra: compras feitas ANTES do dia de fechamento entram na fatura do mês;
-- a partir do dia de fechamento, entram na fatura do mês seguinte.
-- O vencimento ocorre no mês de referência se due_day > closing_day,
-- senão no mês seguinte. Dias inexistentes são ajustados ao último dia do mês.
-- ---------------------------------------------------------------------------
create or replace function public.clamp_day(p_month date, p_day integer)
returns date language sql immutable as $$
  select make_date(
    extract(year from p_month)::int,
    extract(month from p_month)::int,
    least(p_day, extract(day from (date_trunc('month', p_month) + interval '1 month - 1 day'))::int));
$$;

create or replace function public.invoice_reference_month(p_closing_day integer, p_date date)
returns date language sql immutable as $$
  select case
    when p_date >= public.clamp_day(date_trunc('month', p_date)::date, p_closing_day)
      then (date_trunc('month', p_date) + interval '1 month')::date
    else date_trunc('month', p_date)::date
  end;
$$;

create or replace function public.invoice_closing_date(p_closing_day integer, p_reference date)
returns date language sql immutable as $$
  select public.clamp_day(p_reference, p_closing_day);
$$;

create or replace function public.invoice_due_date(p_closing_day integer, p_due_day integer, p_reference date)
returns date language sql immutable as $$
  select case
    when p_due_day > p_closing_day then public.clamp_day(p_reference, p_due_day)
    else public.clamp_day((p_reference + interval '1 month')::date, p_due_day)
  end;
$$;

create or replace function public.ensure_invoice(p_card_id uuid, p_reference date)
returns uuid language plpgsql as $$
declare
  v_card public.credit_cards;
  v_id uuid;
begin
  select * into v_card from public.credit_cards where id = p_card_id;
  if not found then
    raise exception 'Cartão não encontrado' using errcode = 'P0002';
  end if;
  select id into v_id from public.card_invoices where card_id = p_card_id and reference_month = p_reference;
  if v_id is null then
    perform public._internal_on();
    insert into public.card_invoices (owner_id, card_id, reference_month, closing_date, due_date)
    values (v_card.owner_id, p_card_id, p_reference,
      public.invoice_closing_date(v_card.closing_day, p_reference),
      public.invoice_due_date(v_card.closing_day, v_card.due_day, p_reference))
    on conflict (card_id, reference_month) do nothing
    returning id into v_id;
    if v_id is null then
      select id into v_id from public.card_invoices where card_id = p_card_id and reference_month = p_reference;
    end if;
  end if;
  return v_id;
end $$;

-- Gera as parcelas (lançamentos) de uma compra. Divide o total em centavos;
-- o resto da divisão é distribuído (1 centavo) nas primeiras parcelas.
create or replace function public._generate_installments(p_purchase_id uuid)
returns void language plpgsql as $$
declare
  p public.card_purchases;
  c public.credit_cards;
  v_base bigint;
  v_rem bigint;
  v_ref date;
  v_inv uuid;
  i integer;
begin
  select * into p from public.card_purchases where id = p_purchase_id;
  select * into c from public.credit_cards where id = p.card_id;
  v_base := p.total_amount_cents / p.installments;
  v_rem := p.total_amount_cents % p.installments;
  v_ref := public.invoice_reference_month(c.closing_day, p.purchase_date);
  perform public._internal_on();
  for i in 0 .. p.installments - 1 loop
    v_inv := public.ensure_invoice(c.id, (v_ref + make_interval(months => i))::date);
    insert into public.transactions (owner_id, type, description, amount_cents, date, category_id,
      card_id, invoice_id, purchase_id, installment_number, installment_total, status, payment_method, notes)
    values (p.owner_id, 'expense', p.description,
      v_base + case when i < v_rem then 1 else 0 end,
      (p.purchase_date + make_interval(months => i))::date,
      p.category_id, c.id, v_inv, p.id, i + 1, p.installments, 'paid', 'credit_card', p.notes);
  end loop;
end $$;

create or replace function public._purchase_has_payments(p_purchase_id uuid)
returns boolean language sql stable as $$
  select exists (
    select 1 from public.transactions t
    join public.invoice_payments ip on ip.invoice_id = t.invoice_id
    where t.purchase_id = p_purchase_id);
$$;

create or replace function public._cleanup_empty_invoices(p_card_id uuid)
returns void language plpgsql as $$
begin
  perform public._internal_on();
  delete from public.card_invoices ci
  where ci.card_id = p_card_id
    and not exists (select 1 from public.transactions t where t.invoice_id = ci.id)
    and not exists (select 1 from public.invoice_payments ip where ip.invoice_id = ci.id);
end $$;

create or replace function public.create_card_purchase(
  p_card_id uuid, p_description text, p_total_cents bigint, p_installments integer,
  p_purchase_date date, p_category_id uuid default null, p_notes text default null)
returns uuid language plpgsql as $$
declare
  v_card public.credit_cards;
  v_id uuid;
begin
  select * into v_card from public.credit_cards where id = p_card_id and owner_id = auth.uid();
  if not found then
    raise exception 'Cartão não encontrado' using errcode = 'P0002';
  end if;
  if v_card.is_archived then
    raise exception 'Cartão arquivado não aceita novas compras' using errcode = '22023';
  end if;
  if p_total_cents is null or p_total_cents <= 0 then
    raise exception 'Valor deve ser maior que zero' using errcode = '22023';
  end if;
  if p_installments is null or p_installments < 1 or p_installments > 48 then
    raise exception 'Número de parcelas inválido (1 a 48)' using errcode = '22023';
  end if;
  if p_total_cents < p_installments then
    raise exception 'Valor insuficiente para o número de parcelas' using errcode = '22023';
  end if;
  perform public._internal_on();
  insert into public.card_purchases (owner_id, card_id, description, total_amount_cents, installments,
    purchase_date, category_id, notes)
  values (auth.uid(), p_card_id, btrim(p_description), p_total_cents, p_installments,
    p_purchase_date, p_category_id, nullif(btrim(coalesce(p_notes, '')), ''))
  returning id into v_id;
  perform public._generate_installments(v_id);
  perform public._internal_off();
  return v_id;
end $$;

create or replace function public.update_card_purchase(
  p_purchase_id uuid, p_card_id uuid, p_description text, p_total_cents bigint, p_installments integer,
  p_purchase_date date, p_category_id uuid default null, p_notes text default null)
returns uuid language plpgsql as $$
declare
  v_old public.card_purchases;
  v_card public.credit_cards;
begin
  select * into v_old from public.card_purchases where id = p_purchase_id and owner_id = auth.uid() for update;
  if not found then
    raise exception 'Compra não encontrada' using errcode = 'P0002';
  end if;
  if public._purchase_has_payments(p_purchase_id) then
    raise exception 'Esta compra está em fatura com pagamento registrado; estorne o pagamento antes de alterá-la'
      using errcode = '22023';
  end if;
  select * into v_card from public.credit_cards where id = p_card_id and owner_id = auth.uid();
  if not found then
    raise exception 'Cartão não encontrado' using errcode = 'P0002';
  end if;
  if p_total_cents is null or p_total_cents <= 0 or p_installments < 1 or p_installments > 48
     or p_total_cents < p_installments then
    raise exception 'Valor ou parcelas inválidos' using errcode = '22023';
  end if;
  perform public._internal_on();
  delete from public.transactions where purchase_id = p_purchase_id;
  update public.card_purchases set card_id = p_card_id, description = btrim(p_description),
    total_amount_cents = p_total_cents, installments = p_installments, purchase_date = p_purchase_date,
    category_id = p_category_id, notes = nullif(btrim(coalesce(p_notes, '')), '')
  where id = p_purchase_id;
  perform public._generate_installments(p_purchase_id);
  perform public._cleanup_empty_invoices(v_old.card_id);
  if v_old.card_id <> p_card_id then
    perform public._cleanup_empty_invoices(p_card_id);
  end if;
  perform public._internal_off();
  return p_purchase_id;
end $$;

create or replace function public.delete_card_purchase(p_purchase_id uuid)
returns void language plpgsql as $$
declare
  v_old public.card_purchases;
begin
  select * into v_old from public.card_purchases where id = p_purchase_id and owner_id = auth.uid() for update;
  if not found then
    raise exception 'Compra não encontrada' using errcode = 'P0002';
  end if;
  if public._purchase_has_payments(p_purchase_id) then
    raise exception 'Esta compra está em fatura com pagamento registrado; estorne o pagamento antes de excluí-la'
      using errcode = '22023';
  end if;
  perform public._internal_on();
  delete from public.card_purchases where id = p_purchase_id;
  perform public._cleanup_empty_invoices(v_old.card_id);
  perform public._internal_off();
end $$;

-- Cartão: closing/due day alterados recalculam datas das faturas sem pagamento?
-- Mantemos o histórico: faturas existentes preservam suas datas; novas compras
-- usam as novas regras.

-- ---------------------------------------------------------------------------
-- Visões (security_invoker: respeitam o RLS de quem consulta)
-- ---------------------------------------------------------------------------
create or replace view public.v_card_invoices with (security_invoker = true) as
select ci.*,
  coalesce(t.total, 0)::bigint as total_cents,
  coalesce(p.paid, 0)::bigint as paid_cents,
  (coalesce(t.total, 0) - coalesce(p.paid, 0))::bigint as remaining_cents,
  case
    when coalesce(t.total, 0) > 0 and coalesce(p.paid, 0) >= coalesce(t.total, 0) then 'paid'
    when public.app_today() < ci.closing_date then 'open'
    when public.app_today() > ci.due_date then 'overdue'
    else 'closed'
  end as status
from public.card_invoices ci
left join lateral (select sum(amount_cents) as total from public.transactions where invoice_id = ci.id) t on true
left join lateral (select sum(amount_cents) as paid from public.invoice_payments where invoice_id = ci.id) p on true;

create or replace view public.v_credit_cards with (security_invoker = true) as
select c.*,
  (coalesce(t.total, 0) - coalesce(p.paid, 0))::bigint as used_cents,
  (c.limit_cents - (coalesce(t.total, 0) - coalesce(p.paid, 0)))::bigint as available_cents,
  public.invoice_reference_month(c.closing_day, public.app_today()) as current_reference_month
from public.credit_cards c
left join lateral (select sum(amount_cents) as total from public.transactions where card_id = c.id) t on true
left join lateral (select sum(amount_cents) as paid from public.invoice_payments where card_id = c.id) p on true;

-- Saldo atual: somente movimentos efetivados (status pago) com data até hoje.
-- Saldo previsto: inclui pendentes e datas futuras.
create or replace view public.v_account_balances with (security_invoker = true) as
select a.*,
  (a.initial_balance_cents
    + coalesce((select sum(case when t.type = 'income' then t.amount_cents else -t.amount_cents end)
        from public.transactions t
        where t.account_id = a.id and t.status = 'paid' and t.date <= public.app_today()), 0)
    + coalesce((select sum(tr.amount_cents) from public.transfers tr
        where tr.to_account_id = a.id and tr.date <= public.app_today()), 0)
    - coalesce((select sum(tr.amount_cents) from public.transfers tr
        where tr.from_account_id = a.id and tr.date <= public.app_today()), 0)
    - coalesce((select sum(ip.amount_cents) from public.invoice_payments ip
        where ip.account_id = a.id and ip.payment_date <= public.app_today()), 0)
  )::bigint as current_balance_cents,
  (a.initial_balance_cents
    + coalesce((select sum(case when t.type = 'income' then t.amount_cents else -t.amount_cents end)
        from public.transactions t where t.account_id = a.id), 0)
    + coalesce((select sum(tr.amount_cents) from public.transfers tr where tr.to_account_id = a.id), 0)
    - coalesce((select sum(tr.amount_cents) from public.transfers tr where tr.from_account_id = a.id), 0)
    - coalesce((select sum(ip.amount_cents) from public.invoice_payments ip where ip.account_id = a.id), 0)
  )::bigint as projected_balance_cents
from public.bank_accounts a;

create or replace view public.v_bills with (security_invoker = true) as
select b.*,
  case when b.status = 'pending' and b.due_date < public.app_today() then 'overdue' else b.status::text end
    as effective_status,
  (b.due_date - public.app_today()) as days_until_due
from public.bills b;

create or replace view public.v_goals with (security_invoker = true) as
select g.*,
  coalesce((select sum(gc.amount_cents) from public.goal_contributions gc where gc.goal_id = g.id), 0)::bigint
    as saved_cents
from public.goals g;

-- ---------------------------------------------------------------------------
-- Pagamento de fatura
-- ---------------------------------------------------------------------------
create or replace function public.pay_invoice(
  p_invoice_id uuid, p_account_id uuid, p_amount_cents bigint, p_payment_date date, p_notes text default null)
returns uuid language plpgsql as $$
declare
  v_inv public.card_invoices;
  v_total bigint;
  v_paid bigint;
  v_id uuid;
begin
  select * into v_inv from public.card_invoices where id = p_invoice_id and owner_id = auth.uid() for update;
  if not found then
    raise exception 'Fatura não encontrada' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.bank_accounts where id = p_account_id and owner_id = auth.uid()) then
    raise exception 'Conta bancária não encontrada' using errcode = 'P0002';
  end if;
  select coalesce(sum(amount_cents), 0) into v_total from public.transactions where invoice_id = p_invoice_id;
  select coalesce(sum(amount_cents), 0) into v_paid from public.invoice_payments where invoice_id = p_invoice_id;
  if p_amount_cents is null or p_amount_cents <= 0 then
    raise exception 'Valor deve ser maior que zero' using errcode = '22023';
  end if;
  if p_amount_cents > v_total - v_paid then
    raise exception 'Valor maior que o saldo em aberto da fatura (% centavos)', v_total - v_paid
      using errcode = '22023';
  end if;
  perform public._internal_on();
  insert into public.invoice_payments (owner_id, invoice_id, card_id, account_id, amount_cents, payment_date, notes)
  values (auth.uid(), p_invoice_id, v_inv.card_id, p_account_id, p_amount_cents, p_payment_date,
    nullif(btrim(coalesce(p_notes, '')), ''))
  returning id into v_id;
  perform public._internal_off();
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- Contas a pagar/receber: recorrência, pagamento, estorno, cancelamento
-- ---------------------------------------------------------------------------
create or replace function public._next_due(p_date date, p_freq public.recurrence_freq, p_steps integer)
returns date language sql immutable as $$
  select case p_freq
    when 'weekly' then p_date + (7 * p_steps)
    when 'monthly' then (p_date + make_interval(months => p_steps))::date
    when 'yearly' then (p_date + make_interval(years => p_steps))::date
    else p_date
  end;
$$;

-- Gera ocorrências futuras das séries recorrentes até o horizonte informado.
create or replace function public.ensure_bill_occurrences(p_horizon date default null)
returns integer language plpgsql as $$
declare
  v_horizon date := coalesce(p_horizon, public.app_today() + 45);
  r record;
  v_next date;
  v_base date;
  v_steps integer;
  v_count integer := 0;
begin
  if v_horizon > public.app_today() + 400 then
    v_horizon := public.app_today() + 400;
  end if;
  perform public._internal_on();
  for r in
    select distinct on (b.series_id) b.*,
      (select b0.due_date from public.bills b0 where b0.series_id = b.series_id and b0.series_index = 0) as first_due
    from public.bills b
    where b.owner_id = auth.uid()
    order by b.series_id, b.series_index desc
  loop
    continue when r.recurrence = 'none';
    v_base := coalesce(r.first_due, r.due_date);
    v_steps := r.series_index;
    loop
      v_steps := v_steps + 1;
      -- calcula a partir da primeira data para não "encolher" dias (31 → 28 → 28...)
      v_next := public._next_due(v_base, r.recurrence, v_steps);
      exit when v_next > v_horizon;
      exit when r.recurrence_end_date is not null and v_next > r.recurrence_end_date;
      insert into public.bills (owner_id, kind, description, amount_cents, due_date, category_id, account_id,
        status, recurrence, recurrence_end_date, series_id, series_index, reminder_days_before, notes)
      values (r.owner_id, r.kind, r.description, r.amount_cents, v_next, r.category_id, r.account_id,
        'pending', r.recurrence, r.recurrence_end_date, r.series_id, v_steps, r.reminder_days_before, r.notes)
      on conflict (series_id, series_index) do nothing;
      v_count := v_count + 1;
      exit when v_count > 500;
    end loop;
  end loop;
  perform public._internal_off();
  return v_count;
end $$;

create or replace function public.pay_bill(
  p_bill_id uuid, p_account_id uuid, p_amount_cents bigint default null, p_paid_date date default null,
  p_payment_method public.payment_method default null)
returns uuid language plpgsql as $$
declare
  v_bill public.bills;
  v_amount bigint;
  v_date date;
  v_tx uuid;
begin
  select * into v_bill from public.bills where id = p_bill_id and owner_id = auth.uid() for update;
  if not found then
    raise exception 'Conta não encontrada' using errcode = 'P0002';
  end if;
  if v_bill.status <> 'pending' then
    raise exception 'Somente contas pendentes podem ser pagas/recebidas' using errcode = '22023';
  end if;
  if p_account_id is null
     or not exists (select 1 from public.bank_accounts where id = p_account_id and owner_id = auth.uid()) then
    raise exception 'Conta bancária não encontrada' using errcode = 'P0002';
  end if;
  v_amount := coalesce(p_amount_cents, v_bill.amount_cents);
  if v_amount <= 0 then
    raise exception 'Valor deve ser maior que zero' using errcode = '22023';
  end if;
  v_date := coalesce(p_paid_date, public.app_today());
  perform public._internal_on();
  insert into public.transactions (owner_id, type, description, amount_cents, date, category_id, account_id,
    bill_id, status, payment_method, notes)
  values (auth.uid(), case when v_bill.kind = 'receivable' then 'income' else 'expense' end::public.transaction_type,
    v_bill.description, v_amount, v_date, v_bill.category_id, p_account_id, v_bill.id, 'paid',
    p_payment_method, v_bill.notes)
  returning id into v_tx;
  update public.bills set status = 'paid', paid_at = v_date, paid_amount_cents = v_amount, transaction_id = v_tx,
    account_id = p_account_id
  where id = p_bill_id;
  perform public._internal_off();
  if v_bill.recurrence <> 'none' then
    perform public.ensure_bill_occurrences(greatest(public.app_today() + 45,
      public._next_due(v_bill.due_date, v_bill.recurrence, 1)));
  end if;
  return v_tx;
end $$;

create or replace function public.reopen_bill(p_bill_id uuid)
returns void language plpgsql as $$
declare
  v_bill public.bills;
begin
  select * into v_bill from public.bills where id = p_bill_id and owner_id = auth.uid() for update;
  if not found then
    raise exception 'Conta não encontrada' using errcode = 'P0002';
  end if;
  if v_bill.status = 'pending' then
    return;
  end if;
  perform public._internal_on();
  update public.bills set status = 'pending', paid_at = null, paid_amount_cents = null, transaction_id = null
  where id = p_bill_id;
  if v_bill.transaction_id is not null then
    delete from public.transactions where id = v_bill.transaction_id;
  end if;
  perform public._internal_off();
end $$;

create or replace function public.cancel_bill(p_bill_id uuid)
returns void language plpgsql as $$
begin
  if not exists (select 1 from public.bills where id = p_bill_id and owner_id = auth.uid() and status = 'pending') then
    raise exception 'Somente contas pendentes podem ser canceladas' using errcode = '22023';
  end if;
  perform public._internal_on();
  update public.bills set status = 'cancelled' where id = p_bill_id;
  perform public._internal_off();
end $$;

-- ---------------------------------------------------------------------------
-- Relatórios (regime de competência: lançamentos efetivados por data)
-- p_owner é sempre filtrado explicitamente, além do RLS.
-- ---------------------------------------------------------------------------
create or replace function public.fin_summary(
  p_from date, p_to date, p_account uuid default null, p_owner uuid default null)
returns table (income_cents bigint, expense_cents bigint, net_cents bigint, transaction_count bigint,
  pending_income_cents bigint, pending_expense_cents bigint)
language sql stable as $$
  select
    coalesce(sum(amount_cents) filter (where type = 'income' and status = 'paid'), 0)::bigint,
    coalesce(sum(amount_cents) filter (where type = 'expense' and status = 'paid'), 0)::bigint,
    (coalesce(sum(amount_cents) filter (where type = 'income' and status = 'paid'), 0)
      - coalesce(sum(amount_cents) filter (where type = 'expense' and status = 'paid'), 0))::bigint,
    count(*) filter (where status = 'paid'),
    coalesce(sum(amount_cents) filter (where type = 'income' and status = 'pending'), 0)::bigint,
    coalesce(sum(amount_cents) filter (where type = 'expense' and status = 'pending'), 0)::bigint
  from public.transactions
  where owner_id = coalesce(p_owner, auth.uid())
    and date between p_from and p_to
    and (p_account is null or account_id = p_account);
$$;

create or replace function public.fin_by_category(
  p_from date, p_to date, p_type public.transaction_type, p_account uuid default null, p_owner uuid default null)
returns table (category_id uuid, category_name text, color text, total_cents bigint, transaction_count bigint)
language sql stable as $$
  select t.category_id, coalesce(c.name, 'Sem categoria'), coalesce(c.color, '#94a3b8'),
    sum(t.amount_cents)::bigint, count(*)
  from public.transactions t
  left join public.categories c on c.id = t.category_id
  where t.owner_id = coalesce(p_owner, auth.uid())
    and t.type = p_type and t.status = 'paid'
    and t.date between p_from and p_to
    and (p_account is null or t.account_id = p_account)
  group by t.category_id, c.name, c.color
  order by 4 desc;
$$;

create or replace function public._buckets(p_from date, p_to date, p_bucket text)
returns table (bucket_start date, bucket_end date) language sql immutable as $$
  select g::date,
    least(p_to, case when p_bucket = 'day' then g::date
      else (g + interval '1 month' - interval '1 day')::date end)
  from generate_series(
    case when p_bucket = 'day' then p_from::timestamp else date_trunc('month', p_from) end,
    p_to::timestamp,
    case when p_bucket = 'day' then interval '1 day' else interval '1 month' end) g;
$$;

create or replace function public.fin_timeseries(
  p_from date, p_to date, p_bucket text default 'month', p_account uuid default null, p_owner uuid default null)
returns table (bucket date, income_cents bigint, expense_cents bigint, net_cents bigint)
language sql stable as $$
  select b.bucket_start,
    coalesce(sum(t.amount_cents) filter (where t.type = 'income'), 0)::bigint,
    coalesce(sum(t.amount_cents) filter (where t.type = 'expense'), 0)::bigint,
    (coalesce(sum(t.amount_cents) filter (where t.type = 'income'), 0)
      - coalesce(sum(t.amount_cents) filter (where t.type = 'expense'), 0))::bigint
  from public._buckets(p_from, p_to, p_bucket) b
  left join public.transactions t
    on t.owner_id = coalesce(p_owner, auth.uid())
   and t.status = 'paid'
   and t.date between greatest(b.bucket_start, p_from) and b.bucket_end
   and (p_account is null or t.account_id = p_account)
  group by b.bucket_start
  order by b.bucket_start;
$$;

-- Saldo total (ou de uma conta) ao final de cada período.
create or replace function public.fin_balance_series(
  p_from date, p_to date, p_bucket text default 'month', p_account uuid default null, p_owner uuid default null)
returns table (bucket date, balance_cents bigint)
language sql stable as $$
  with o as (select coalesce(p_owner, auth.uid()) as id)
  select b.bucket_start,
    ( coalesce((select sum(a.initial_balance_cents) from public.bank_accounts a, o
         where a.owner_id = o.id and (p_account is null or a.id = p_account)), 0)
    + coalesce((select sum(case when t.type = 'income' then t.amount_cents else -t.amount_cents end)
         from public.transactions t, o
         where t.owner_id = o.id and t.account_id is not null and t.status = 'paid' and t.date <= b.bucket_end
           and (p_account is null or t.account_id = p_account)), 0)
    - coalesce((select sum(ip.amount_cents) from public.invoice_payments ip, o
         where ip.owner_id = o.id and ip.payment_date <= b.bucket_end
           and (p_account is null or ip.account_id = p_account)), 0)
    + case when p_account is null then 0 else
        coalesce((select sum(tr.amount_cents) from public.transfers tr, o
          where tr.owner_id = o.id and tr.to_account_id = p_account and tr.date <= b.bucket_end), 0)
      - coalesce((select sum(tr.amount_cents) from public.transfers tr, o
          where tr.owner_id = o.id and tr.from_account_id = p_account and tr.date <= b.bucket_end), 0)
      end
    )::bigint
  from public._buckets(p_from, p_to, p_bucket) b
  order by b.bucket_start;
$$;

-- Fluxo de caixa (regime de caixa): o que efetivamente entrou/saiu das contas.
-- Compras no cartão entram no caixa quando a fatura é paga.
create or replace function public.fin_cashflow(
  p_from date, p_to date, p_bucket text default 'month', p_account uuid default null, p_owner uuid default null)
returns table (bucket date, inflow_cents bigint, outflow_cents bigint, net_cents bigint)
language sql stable as $$
  with o as (select coalesce(p_owner, auth.uid()) as id),
  mov as (
    select t.date as d,
      case when t.type = 'income' then t.amount_cents else 0 end as inflow,
      case when t.type = 'expense' then t.amount_cents else 0 end as outflow
    from public.transactions t, o
    where t.owner_id = o.id and t.account_id is not null and t.status = 'paid'
      and t.date between p_from and p_to and (p_account is null or t.account_id = p_account)
    union all
    select ip.payment_date, 0, ip.amount_cents from public.invoice_payments ip, o
    where ip.owner_id = o.id and ip.payment_date between p_from and p_to
      and (p_account is null or ip.account_id = p_account)
    union all
    select tr.date, tr.amount_cents, 0 from public.transfers tr, o
    where p_account is not null and tr.owner_id = o.id and tr.to_account_id = p_account
      and tr.date between p_from and p_to
    union all
    select tr.date, 0, tr.amount_cents from public.transfers tr, o
    where p_account is not null and tr.owner_id = o.id and tr.from_account_id = p_account
      and tr.date between p_from and p_to
  )
  select b.bucket_start,
    coalesce(sum(m.inflow), 0)::bigint, coalesce(sum(m.outflow), 0)::bigint,
    (coalesce(sum(m.inflow), 0) - coalesce(sum(m.outflow), 0))::bigint
  from public._buckets(p_from, p_to, p_bucket) b
  left join mov m on m.d between greatest(b.bucket_start, p_from) and b.bucket_end
  group by b.bucket_start
  order by b.bucket_start;
$$;

-- Acompanhamento de orçamentos de um mês
create or replace function public.fin_budget_progress(p_month date, p_owner uuid default null)
returns table (budget_id uuid, category_id uuid, category_name text, color text, amount_cents bigint,
  spent_cents bigint, alert_threshold smallint, percent numeric)
language sql stable as $$
  select bu.id, bu.category_id, coalesce(c.name, 'Orçamento geral'), coalesce(c.color, '#6366f1'),
    bu.amount_cents, coalesce(s.spent, 0)::bigint, bu.alert_threshold,
    round(coalesce(s.spent, 0) * 100.0 / bu.amount_cents, 1)
  from public.budgets bu
  left join public.categories c on c.id = bu.category_id
  left join lateral (
    select sum(t.amount_cents) as spent from public.transactions t
    where t.owner_id = bu.owner_id and t.type = 'expense' and t.status = 'paid'
      and t.date >= bu.month and t.date < (bu.month + interval '1 month')::date
      and (bu.category_id is null or t.category_id = bu.category_id)
  ) s on true
  where bu.owner_id = coalesce(p_owner, auth.uid()) and bu.month = date_trunc('month', p_month)::date
  order by bu.category_id nulls first, c.name;
$$;
