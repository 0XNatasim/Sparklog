-- 0167: add or remove hours before a payroll week is posted (V2.4.345).
--
-- Why: the owner compared her own computation of week 43 with Sparklog's and found 1.25 h more; she needs a way to add or
-- remove a number of hours for one employee, at the simple (1x), 1.5x or double (2x) rate, before « Comptabiliser ».
--
-- payroll_hour_adjustments: one row per employee and CCQ week (keyed by its Saturday) with a signed number of minutes for each
-- rate and a written reason. Read by managers; NEVER written directly (no grant): the only door is set_payroll_hour_adjustment
-- (owner = is_privileged: manager role + 2FA), audited, refused once the week is posted (a posted talon is frozen), the three
-- amounts zero = the adjustment is removed. The app adds these minutes to the hours of the week before the talon is computed.
-- Replayable.

create table if not exists public.payroll_hour_adjustments (
  user_id uuid not null references public.profiles(id) on delete cascade,
  week_end date not null,
  regular_minutes integer not null default 0,
  ot15_minutes integer not null default 0,
  ot20_minutes integer not null default 0,
  reason text not null,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, week_end),
  constraint payroll_hour_adjustments_saturday_chk check (extract(dow from week_end) = 6),
  constraint payroll_hour_adjustments_regular_chk check (regular_minutes between -2400 and 2400),
  constraint payroll_hour_adjustments_ot15_chk check (ot15_minutes between -2400 and 2400),
  constraint payroll_hour_adjustments_ot20_chk check (ot20_minutes between -2400 and 2400),
  constraint payroll_hour_adjustments_reason_chk check (char_length(btrim(reason)) between 3 and 500)
);

alter table public.payroll_hour_adjustments enable row level security;

revoke all on public.payroll_hour_adjustments from public, anon, authenticated;
grant select on public.payroll_hour_adjustments to authenticated;

drop policy if exists "payroll hour adjustments: manager read" on public.payroll_hour_adjustments;
create policy "payroll hour adjustments: manager read" on public.payroll_hour_adjustments
  for select to authenticated using (public.get_my_role() = 'manager');

create or replace function public.set_payroll_hour_adjustment(
  p_user_id uuid, p_week_end date, p_regular integer, p_ot15 integer, p_ot20 integer, p_reason text
)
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
  reg integer := coalesce(p_regular, 0);
  o15 integer := coalesce(p_ot15, 0);
  o20 integer := coalesce(p_ot20, 0);
begin
  if actor_id is null or not public.is_privileged() then
    raise exception using errcode = '42501', message = 'owner_role_required';
  end if;
  if p_week_end is null or extract(dow from p_week_end) <> 6 then
    raise exception using errcode = '22023', message = 'invalid_week';
  end if;
  if reg not between -2400 and 2400 or o15 not between -2400 and 2400 or o20 not between -2400 and 2400 then
    raise exception using errcode = '22023', message = 'invalid_minutes';
  end if;
  select p.full_name into person_name from public.profiles p where p.id = p_user_id;
  if not found then
    raise exception using errcode = '22023', message = 'employee_not_found';
  end if;
  -- A posted week is frozen (its talon is kept): the hours can no longer change.
  if exists (select 1 from public.payroll_period_ledger l where l.user_id = p_user_id and l.period_end = p_week_end) then
    raise exception using errcode = '55000', message = 'week_already_posted';
  end if;
  actor_name := public.audit_actor_name(actor_id);

  if reg = 0 and o15 = 0 and o20 = 0 then
    delete from public.payroll_hour_adjustments where user_id = p_user_id and week_end = p_week_end;
    insert into public.audit_log (actor_id, actor_name, action, target_user_id, target_name, details)
    values (actor_id, actor_name, 'payroll_hours_adjustment_cleared', p_user_id, person_name,
            jsonb_build_object('week_end', p_week_end));
    return;
  end if;

  if char_length(clean_reason) < 3 or char_length(clean_reason) > 500 then
    raise exception using errcode = '22023', message = 'reason_required';
  end if;
  insert into public.payroll_hour_adjustments (user_id, week_end, regular_minutes, ot15_minutes, ot20_minutes, reason, updated_by)
  values (p_user_id, p_week_end, reg, o15, o20, clean_reason, actor_id)
  on conflict (user_id, week_end) do update
    set regular_minutes = excluded.regular_minutes, ot15_minutes = excluded.ot15_minutes, ot20_minutes = excluded.ot20_minutes,
        reason = excluded.reason, updated_by = excluded.updated_by, updated_at = now();
  insert into public.audit_log (actor_id, actor_name, action, target_user_id, target_name, details)
  values (actor_id, actor_name, 'payroll_hours_adjusted', p_user_id, person_name,
          jsonb_build_object('week_end', p_week_end, 'regular_minutes', reg, 'ot15_minutes', o15, 'ot20_minutes', o20, 'reason', clean_reason));
end;
$function$;

revoke all on function public.set_payroll_hour_adjustment(uuid, date, integer, integer, integer, text) from public, anon;
grant execute on function public.set_payroll_hour_adjustment(uuid, date, integer, integer, integer, text) to authenticated;
