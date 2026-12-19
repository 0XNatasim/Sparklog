-- 0188: a submitted sheet is always locked (V2.4.438).
--
-- Found 2026-12-18: two foreman sheets (« CONTREMAÎTRE ») created by the owner from the emergency timesheet with « submit
-- for the employee » (create_job_for_employee p_submit => true, 0137) were stored status = 'submitted' but locked = false.
-- submit_manager_entry_for_employee (0137) and submit_job_for_employee (0157) also set status = 'submitted' without locking.
-- Every other path stores submitted + locked (employee RLS policies, save_own_job), and the return RPCs
-- (return_job_for_correction, return_job_for_proof, return_foreman_note_sheet) refuse a submitted sheet that is not locked
-- (job_state_changed), so those sheets could never be returned for correction.
--
-- Fix: trigger jobs_lock_on_submit (before insert or update of status) sets locked = true whenever a row becomes
-- 'submitted' (insert, or status changed to 'submitted'). It never unlocks anything and never touches a row that stays in
-- the same status. Backfill: lock the submitted rows that are not locked. Replayable.

create or replace function public.jobs_lock_on_submit()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
begin
  if new.status = 'submitted' and (tg_op = 'INSERT' or old.status is distinct from 'submitted') then
    new.locked := true;
  end if;
  return new;
end;
$function$;

revoke all on function public.jobs_lock_on_submit() from public, anon, authenticated;

drop trigger if exists jobs_lock_on_submit on public.jobs;
create trigger jobs_lock_on_submit
  before insert or update of status on public.jobs
  for each row execute function public.jobs_lock_on_submit();

update public.jobs set locked = true where status = 'submitted' and not locked;
