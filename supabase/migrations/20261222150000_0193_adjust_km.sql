-- 0193: « Ajuster les heures » can also add or remove KILOMETRES (V2.4.461).
--
-- Why: a day worked after its week was posted is paid on a later talon with « Ajuster les heures », which had no field for its
-- kilometres. They are now paid on the talon's normal « Indemnité utilisation véhicule » line, at the employee's own rate (not taxable).
--
-- payroll_hour_adjustments.km: signed kilometres (±5000, one decimal). set_payroll_hour_adjustment gets an 8th argument p_km
-- (default 0, so an app that sends fewer keeps working); the other rules are unchanged: privileged only, refused once the week is
-- posted, audited, everything zero = the adjustment is removed. Replayable.

alter table public.payroll_hour_adjustments add column if not exists km numeric(6,1) not null default 0;
alter table public.payroll_hour_adjustments drop constraint if exists payroll_hour_adjustments_km_chk;
alter table public.payroll_hour_adjustments add constraint payroll_hour_adjustments_km_chk check (km between -5000 and 5000);

-- The old seven-argument signature is replaced (two signatures that differ only by a default would make every call ambiguous).
drop function if exists public.set_payroll_hour_adjustment(uuid, date, integer, integer, integer, text, integer);

create or replace function public.set_payroll_hour_adjustment(
  p_user_id uuid, p_week_end date, p_regular integer, p_ot15 integer, p_ot20 integer, p_reason text, p_return integer default 0, p_km numeric default 0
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
  kms numeric := round(coalesce(p_km, 0), 1);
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
  if kms not between -5000 and 5000 then
    raise exception using errcode = '22023', message = 'invalid_km';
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

  if reg = 0 and o15 = 0 and o20 = 0 and ret = 0 and kms = 0 then
    delete from public.payroll_hour_adjustments where user_id = p_user_id and week_end = p_week_end;
    insert into public.audit_log (actor_id, actor_name, action, target_user_id, target_name, details)
    values (actor_id, actor_name, 'payroll_hours_adjustment_cleared', p_user_id, person_name,
            jsonb_build_object('week_end', p_week_end));
    return;
  end if;

  if char_length(clean_reason) < 3 or char_length(clean_reason) > 500 then
    raise exception using errcode = '22023', message = 'reason_required';
  end if;
  insert into public.payroll_hour_adjustments (user_id, week_end, regular_minutes, ot15_minutes, ot20_minutes, return_minutes, km, reason, updated_by)
  values (p_user_id, p_week_end, reg, o15, o20, ret, kms, clean_reason, actor_id)
  on conflict (user_id, week_end) do update
    set regular_minutes = excluded.regular_minutes, ot15_minutes = excluded.ot15_minutes, ot20_minutes = excluded.ot20_minutes,
        return_minutes = excluded.return_minutes, km = excluded.km, reason = excluded.reason, updated_by = excluded.updated_by, updated_at = now();
  insert into public.audit_log (actor_id, actor_name, action, target_user_id, target_name, details)
  values (actor_id, actor_name, 'payroll_hours_adjusted', p_user_id, person_name,
          jsonb_build_object('week_end', p_week_end, 'regular_minutes', reg, 'ot15_minutes', o15, 'ot20_minutes', o20,
                             'return_minutes', ret, 'km', kms, 'reason', clean_reason));
end;
$function$;

revoke all on function public.set_payroll_hour_adjustment(uuid, date, integer, integer, integer, text, integer, numeric) from public, anon;
grant execute on function public.set_payroll_hour_adjustment(uuid, date, integer, integer, integer, text, integer, numeric) to authenticated;
