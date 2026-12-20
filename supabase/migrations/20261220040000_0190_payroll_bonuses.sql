-- 0190: boni sur la paie de la semaine (V2.4.455).
--
-- Why: the owner wants to add a dollar amount (a bonus) to one employee's pay of one week (2026-12-19). It is TAXABLE
-- (gross, federal / Québec tax, RRQ, EI, RQAP) and stays outside the CCQ layer: no 13 % vacation pay on it (owner decision
-- 2026-12-19, « sans 13 % »), no CCQ levy, no pension.
--
-- payroll_bonuses: one row per employee and CCQ week (keyed by its Saturday): amount 0,01–50 000 $ in cents + a written reason.
-- Read by managers; NEVER written directly (no grant): the only door is set_payroll_bonus (owner = is_privileged: manager role
-- + 2FA), audited, refused once the week is posted (a posted talon is frozen); an amount of 0 removes the bonus.
-- Replayable.

create table if not exists public.payroll_bonuses (
  user_id uuid not null references public.profiles(id) on delete cascade,
  week_end date not null,
  amount numeric(10, 2) not null,
  reason text not null,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, week_end),
  constraint payroll_bonuses_saturday_chk check (extract(dow from week_end) = 6),
  constraint payroll_bonuses_amount_chk check (amount > 0 and amount <= 50000 and amount = round(amount, 2)),
  constraint payroll_bonuses_reason_chk check (char_length(btrim(reason)) between 3 and 500)
);

alter table public.payroll_bonuses enable row level security;

revoke all on public.payroll_bonuses from public, anon, authenticated;
grant select on public.payroll_bonuses to authenticated;

drop policy if exists "payroll bonuses: manager read" on public.payroll_bonuses;
create policy "payroll bonuses: manager read" on public.payroll_bonuses
  for select to authenticated using (public.get_my_role() = 'manager');

create or replace function public.set_payroll_bonus(p_user_id uuid, p_week_end date, p_amount numeric, p_reason text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  actor_id uuid := auth.uid();
  actor_name text;
  person_name text;
  clean_reason text := btrim(coalesce(p_reason, ''));
  amt numeric := coalesce(p_amount, 0);
begin
  if actor_id is null or not public.is_privileged() then
    raise exception using errcode = '42501', message = 'owner_role_required';
  end if;
  if p_week_end is null or extract(dow from p_week_end) <> 6 then
    raise exception using errcode = '22023', message = 'invalid_week';
  end if;
  if amt < 0 or amt > 50000 or amt <> round(amt, 2) then
    raise exception using errcode = '22023', message = 'invalid_bonus_amount';
  end if;
  select p.full_name into person_name from public.profiles p where p.id = p_user_id;
  if not found then
    raise exception using errcode = '22023', message = 'employee_not_found';
  end if;
  -- A posted week is frozen (its talon is kept): the bonus can no longer change.
  if exists (select 1 from public.payroll_period_ledger l where l.user_id = p_user_id and l.period_end = p_week_end) then
    raise exception using errcode = '55000', message = 'week_already_posted';
  end if;
  actor_name := public.audit_actor_name(actor_id);

  if amt = 0 then
    delete from public.payroll_bonuses where user_id = p_user_id and week_end = p_week_end;
    insert into public.audit_log (actor_id, actor_name, action, target_user_id, target_name, details)
    values (actor_id, actor_name, 'payroll_bonus_cleared', p_user_id, person_name, jsonb_build_object('week_end', p_week_end));
    return;
  end if;

  if char_length(clean_reason) < 3 or char_length(clean_reason) > 500 then
    raise exception using errcode = '22023', message = 'reason_required';
  end if;
  insert into public.payroll_bonuses (user_id, week_end, amount, reason, updated_by)
  values (p_user_id, p_week_end, amt, clean_reason, actor_id)
  on conflict (user_id, week_end) do update
    set amount = excluded.amount, reason = excluded.reason, updated_by = excluded.updated_by, updated_at = now();
  insert into public.audit_log (actor_id, actor_name, action, target_user_id, target_name, details)
  values (actor_id, actor_name, 'payroll_bonus_set', p_user_id, person_name,
          jsonb_build_object('week_end', p_week_end, 'amount', amt, 'reason', clean_reason));
end;
$function$;

revoke all on function public.set_payroll_bonus(uuid, date, numeric, text) from public, anon;
grant execute on function public.set_payroll_bonus(uuid, date, numeric, text) to authenticated;
