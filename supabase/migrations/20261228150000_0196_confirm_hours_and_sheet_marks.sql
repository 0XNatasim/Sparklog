-- 0196: « Heures correctes, payer normalement » + the Secteur / Horaire menus really save (V2.4.476).
--
-- Why:
--   1. Owner request of 2026-12-28: a sheet flagged « heures en dehors du jour » can be right. A manager confirms its hours, the alert
--      goes away for every manager, and the sheet is paid like any day sheet (nothing in the pay calculation reads these columns).
--   2. The policy « jobs: manager update all » no longer exists (managers change sheets through functions only), so the direct updates of
--      jobs.sector (0180) and jobs.shift (0195) changed no row: the two menus answered with an error.
--
-- What:
--   * jobs.hours_confirmed_at / hours_confirmed_by_name, written only by confirm_job_hours; a direct write from the browser is ignored.
--     Any change of the date, Départ or Fin clears them, so the alert comes back.
--   * confirm_job_hours(job, départ, fin, confirm): managers, submitted sheets only; refused when the hours are not the ones the manager
--     saw. Confirming and cancelling are both written in audit_log.
--   * set_job_mark(job, sector, shift): managers; changes only the value given.
-- Replayable. No existing sheet and no pay changes.

alter table public.jobs
  add column if not exists hours_confirmed_at timestamptz,
  add column if not exists hours_confirmed_by_name text;

-- Not SECURITY DEFINER on purpose (same as 0075): current_user tells a direct API write from the function below.
create or replace function public.jobs_hours_confirmation()
returns trigger language plpgsql set search_path to 'public' as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.hours_confirmed_at := case when tg_op = 'UPDATE' then old.hours_confirmed_at end;
    new.hours_confirmed_by_name := case when tg_op = 'UPDATE' then old.hours_confirmed_by_name end;
  end if;
  if tg_op = 'UPDATE' and (new.job_date, new.depart, new.fin) is distinct from (old.job_date, old.depart, old.fin) then
    new.hours_confirmed_at := null;
    new.hours_confirmed_by_name := null;
  end if;
  return new;
end;
$$;

drop trigger if exists jobs_hours_confirmation on public.jobs;
create trigger jobs_hours_confirmation before insert or update on public.jobs
  for each row execute function public.jobs_hours_confirmation();
revoke all on function public.jobs_hours_confirmation() from public, anon, authenticated;

create or replace function public.confirm_job_hours(p_job_id uuid, p_depart time, p_fin time, p_confirm boolean default true)
returns table (id uuid, hours_confirmed_at timestamptz, hours_confirmed_by_name text, updated_at timestamptz)
language plpgsql security definer set search_path to 'public' as $$
declare
  actor uuid := auth.uid();
  current_job public.jobs%rowtype;
  changed_job public.jobs%rowtype;
begin
  if actor is null or coalesce(public.get_my_role(), '') <> 'manager' then
    raise exception using errcode = '42501', message = 'manager_role_required';
  end if;
  select * into current_job from public.jobs j where j.id = p_job_id for update;
  if current_job.id is null then
    raise exception using errcode = 'P0002', message = 'job_not_found';
  end if;
  if current_job.status <> 'submitted'
     or current_job.depart is distinct from p_depart or current_job.fin is distinct from p_fin then
    raise exception using errcode = '40001', message = 'job_state_changed';
  end if;
  -- A second tap, or a second manager: keep the first confirmation and write nothing.
  if (current_job.hours_confirmed_at is not null) = coalesce(p_confirm, true) then
    return query select current_job.id, current_job.hours_confirmed_at, current_job.hours_confirmed_by_name, current_job.updated_at;
    return;
  end if;

  update public.jobs j
     set hours_confirmed_at = case when coalesce(p_confirm, true) then now() end,
         hours_confirmed_by_name = case when coalesce(p_confirm, true) then public.audit_actor_name(actor) end
   where j.id = p_job_id
   returning * into changed_job;

  insert into public.audit_log (actor_id, actor_name, action, target_user_id, target_name, job_id, details)
  values (actor, public.audit_actor_name(actor),
          case when coalesce(p_confirm, true) then 'job_hours_confirmed' else 'job_hours_unconfirmed' end,
          changed_job.user_id, public.audit_actor_name(changed_job.user_id), changed_job.id,
          jsonb_build_object('job_date', changed_job.job_date, 'ot', changed_job.ot,
                             'depart', left(changed_job.depart::text, 5), 'fin', left(changed_job.fin::text, 5)));

  return query select changed_job.id, changed_job.hours_confirmed_at, changed_job.hours_confirmed_by_name, changed_job.updated_at;
end;
$$;
revoke all on function public.confirm_job_hours(uuid, time, time, boolean) from public, anon;
grant execute on function public.confirm_job_hours(uuid, time, time, boolean) to authenticated;

create or replace function public.set_job_mark(p_job_id uuid, p_sector text default null, p_shift text default null)
returns table (id uuid, sector text, shift text, updated_at timestamptz)
language plpgsql security definer set search_path to 'public' as $$
begin
  if auth.uid() is null or coalesce(public.get_my_role(), '') <> 'manager' then
    raise exception using errcode = '42501', message = 'manager_role_required';
  end if;
  -- Two statements: each one fires only the triggers of its own column.
  if p_sector is not null then
    update public.jobs j set sector = p_sector where j.id = p_job_id;
  end if;
  if p_shift is not null then
    update public.jobs j set shift = p_shift where j.id = p_job_id;
  end if;
  return query select j.id, j.sector, j.shift, j.updated_at from public.jobs j where j.id = p_job_id;
  if not found then
    raise exception using errcode = 'P0002', message = 'job_not_found';
  end if;
end;
$$;
revoke all on function public.set_job_mark(uuid, text, text) from public, anon;
grant execute on function public.set_job_mark(uuid, text, text) to authenticated;

notify pgrst, 'reload schema';
