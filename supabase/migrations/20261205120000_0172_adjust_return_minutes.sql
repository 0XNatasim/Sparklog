-- 0172: « Ajuster les heures » can also add or remove RETURN time paid without benefits (V2.4.363).
--
-- Why: on the owner's own talon of week 46 one hour is paid « Régulier à taux horaire » at the plain rate with no social benefits
-- (no hourly benefit line, no safety equipment): that is the return time paid without benefits, not regular time. The adjustment
-- (0167) could only touch the simple / 1.5x / double rates, which pay benefits.
--
-- payroll_hour_adjustments.return_minutes: signed minutes of return without benefits (±40 h, same bound). set_payroll_hour_adjustment
-- gets a 7th argument p_return (default 0, so an old app that sends six keeps working); the five rules are unchanged: privileged
-- only, refused once the week is posted, audited, everything zero = the adjustment is removed. Replayable.

alter table public.payroll_hour_adjustments add column if not exists return_minutes integer not null default 0;
alter table public.payroll_hour_adjustments drop constraint if exists payroll_hour_adjustments_return_chk;
alter table public.payroll_hour_adjustments add constraint payroll_hour_adjustments_return_chk check (return_minutes between -2400 and 2400);

-- The old six-argument signature is replaced (two signatures that differ only by a default would make every call ambiguous).
drop function if exists public.set_payroll_hour_adjustment(uuid, date, integer, integer, integer, text);

create or replace function public.set_payroll_hour_adjustment(
  p_user_id uuid, p_week_end date, p_regular integer, p_ot15 integer, p_ot20 integer, p_reason text, p_return integer default 0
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
  ret integer := coalesce(p_return, 0);
begin
  if actor_id is null or not public.is_privileged() then
    raise exception using errcode = '42501', message = 'owner_role_required';
  end if;
  if p_week_end is null or extract(dow from p_week_end) <> 6 then
    raise exception using errcode = '22023', message = 'invalid_week';
  end if;
  if reg not between -2400 and 2400 or o15 not between -2400 and 2400 or o20 not between -2400 and 2400 or ret not between -2400 and 2400 then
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

  if reg = 0 and o15 = 0 and o20 = 0 and ret = 0 then
    delete from public.payroll_hour_adjustments where user_id = p_user_id and week_end = p_week_end;
    insert into public.audit_log (actor_id, actor_name, action, target_user_id, target_name, details)
    values (actor_id, actor_name, 'payroll_hours_adjustment_cleared', p_user_id, person_name,
            jsonb_build_object('week_end', p_week_end));
    return;
  end if;

  if char_length(clean_reason) < 3 or char_length(clean_reason) > 500 then
    raise exception using errcode = '22023', message = 'reason_required';
  end if;
  insert into public.payroll_hour_adjustments (user_id, week_end, regular_minutes, ot15_minutes, ot20_minutes, return_minutes, reason, updated_by)
  values (p_user_id, p_week_end, reg, o15, o20, ret, clean_reason, actor_id)
  on conflict (user_id, week_end) do update
    set regular_minutes = excluded.regular_minutes, ot15_minutes = excluded.ot15_minutes, ot20_minutes = excluded.ot20_minutes,
        return_minutes = excluded.return_minutes, reason = excluded.reason, updated_by = excluded.updated_by, updated_at = now();
  insert into public.audit_log (actor_id, actor_name, action, target_user_id, target_name, details)
  values (actor_id, actor_name, 'payroll_hours_adjusted', p_user_id, person_name,
          jsonb_build_object('week_end', p_week_end, 'regular_minutes', reg, 'ot15_minutes', o15, 'ot20_minutes', o20,
                             'return_minutes', ret, 'reason', clean_reason));
end;
$function$;

revoke all on function public.set_payroll_hour_adjustment(uuid, date, integer, integer, integer, text, integer) from public, anon;
grant execute on function public.set_payroll_hour_adjustment(uuid, date, integer, integer, integer, text, integer) to authenticated;
