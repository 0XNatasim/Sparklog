-- 0184 — Days reopened by a manager close again by themselves at 00:01 (Montréal).
--
-- A manager reopens an employee's day (Snapshot de la semaine, Rouvrir une journée, À traiter, Équipe en direct): a
-- job_entry_unlocks row with unlocked_until null and reason null, which used to stay until someone removed it. From now
-- on, every night at 00:01 America/Toronto, close_reopened_days() removes those rows.
--
-- Not touched:
--   * reason 'holiday-entry' (Équipe › Absences › « Qui peut entrer pendant les congés »): a standing choice for future
--     holiday days, managed in that card;
--   * reason 'manager_entry' (feuille d'urgence): already ends by itself 14 days later (unlocked_until), the employee
--     needs it to confirm the draft;
--   * a row reopened after midnight today (created_at >= today 00:00 Montréal): a day reopened at 00:00:30 stays open.
-- Jobs are never touched: a job returned for correction stays « à mettre à jour » (only the entry window closes again).
--
-- pg_cron runs in UTC and Montréal is UTC-5 (winter) or UTC-4 (summer): the task runs at 04:01 and 05:01 UTC and the
-- function does nothing unless it is between 00:00 and 00:59 in Montréal, so exactly one run per night does the work.
-- Replayable.

create or replace function public.close_reopened_days()
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  local_now timestamp := now() at time zone 'America/Toronto';
  today_start timestamptz := (date_trunc('day', now() at time zone 'America/Toronto')) at time zone 'America/Toronto';
  n integer := 0;
begin
  if extract(hour from local_now) <> 0 then
    return 0;
  end if;

  with closed as (
    delete from public.job_entry_unlocks u
    where u.reason is null
      and (u.unlocked_until is null or u.unlocked_until > now())
      and u.created_at < today_start
    returning u.user_id, u.job_date
  )
  select count(*) into n from closed;

  if n > 0 then
    insert into public.audit_log (actor_id, actor_name, action, details)
    values (null, 'Système', 'reopened_days_closed', jsonb_build_object('count', n, 'closed_at', now()));
  end if;
  return n;
end;
$function$;
revoke all on function public.close_reopened_days() from public, anon, authenticated;

select cron.unschedule('close-reopened-days') where exists (select 1 from cron.job where jobname = 'close-reopened-days');
select cron.schedule('close-reopened-days', '1 4,5 * * *', $$select public.close_reopened_days();$$);
