-- =============================================================================
-- O GoTrue grava app_metadata personalizado (must_change_password, plan_id) em
-- uma atualização posterior à inserção do usuário. Por isso o gatilho de
-- inserção não os enxerga: sincronizamos também na atualização.
-- (A ação administrativa também aplica os dois valores explicitamente.)
-- =============================================================================
create or replace function public.handle_auth_user_updated()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_plan uuid;
begin
  if new.last_sign_in_at is distinct from old.last_sign_in_at
     or new.email is distinct from old.email then
    update public.profiles set last_sign_in_at = new.last_sign_in_at, email = new.email where id = new.id;
  end if;

  -- troca de senha obrigatória marcada pelo administrador
  if coalesce((new.raw_app_meta_data ->> 'must_change_password')::boolean, false)
     and not coalesce((old.raw_app_meta_data ->> 'must_change_password')::boolean, false) then
    update public.profiles set must_change_password = true where id = new.id;
  end if;

  -- plano escolhido na criação (somente se ainda estiver no plano atribuído por padrão)
  if (new.raw_app_meta_data ->> 'plan_id') is distinct from (old.raw_app_meta_data ->> 'plan_id')
     and nullif(new.raw_app_meta_data ->> 'plan_id', '') is not null then
    begin
      select id into v_plan from public.plans
      where id = (new.raw_app_meta_data ->> 'plan_id')::uuid and is_active;
    exception when invalid_text_representation then
      v_plan := null;
    end;
    if v_plan is not null and new.created_at > now() - interval '5 minutes' then
      update public.subscriptions set plan_id = v_plan where user_id = new.id and plan_id <> v_plan;
    end if;
  end if;
  return new;
end $$;
