-- 0183: tell « Mis à jour » from « À mettre à jour » (V2.4.410).
--
-- Status 'updated' meant two different things: an employee edited a draft (saved -> updated, or a new save of an
-- updated job) and a manager sent a submitted sheet back for correction (submitted -> updated, through
-- return_job_for_correction, return_job_for_proof, return_foreman_note_sheet or auto_return_wrong_proof). Every screen
-- showed both as « À mettre à jour ». Owner's request (2026-12-15): « Mis à jour » when the employee did it,
-- « À mettre à jour » when the sheet was sent back for correction.
--
-- jobs.correction_requested_at is set by the server only (the browser value is always overwritten):
--   * submitted -> updated (any return path)                        : now()
--   * then the employee edits the job's facts or its status changes : null (corrected, « Mis à jour »)
--   * any other write (manager adjust, evidence realignment, ...)   : unchanged
-- No status, state transition or RLS rule changes.

alter table public.jobs add column if not exists correction_requested_at timestamptz;

-- Backfill: an 'updated' job whose last return is newer than its last write (2 s of slack for the return's own update)
-- is still waiting for the employee's correction. Run before the trigger exists, with updated_at frozen (as in 0063).
drop trigger if exists jobs_track_correction_request on public.jobs;
alter table public.jobs disable trigger jobs_set_updated_at;
update public.jobs j
   set correction_requested_at = r.returned_at
  from (
    select a.job_id, max(a.created_at) as returned_at
      from public.audit_log a
     where a.action in ('job_returned_for_correction', 'job_returned_wrong_proof')
       and a.job_id is not null
     group by a.job_id
  ) r
 where j.id = r.job_id
   and j.status = 'updated'
   and j.updated_at <= r.returned_at + interval '2 seconds';

alter table public.jobs enable trigger jobs_set_updated_at;

create or replace function public.jobs_track_correction_request()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if tg_op = 'INSERT' then
    new.correction_requested_at := null;
    return new;
  end if;

  if old.status = 'submitted' and new.status = 'updated' then
    new.correction_requested_at := now();
  elsif old.correction_requested_at is not null
        and (new.status is distinct from 'updated'
             or (auth.uid() is not distinct from new.user_id
                 and (new.job_date is distinct from old.job_date
                      or new.ot is distinct from old.ot
                      or new.depart is distinct from old.depart
                      or new.arrivee is distinct from old.arrivee
                      or new.fin is distinct from old.fin
                      or new.km_total is distinct from old.km_total
                      or new.km_aller is distinct from old.km_aller
                      or new.km_retour is distinct from old.km_retour
                      or new.return_time_minutes is distinct from old.return_time_minutes
                      or new.overtime_evidence_captured is distinct from old.overtime_evidence_captured
                      or new.parking_receipt_captured is distinct from old.parking_receipt_captured))) then
    new.correction_requested_at := null;
  else
    new.correction_requested_at := old.correction_requested_at;
  end if;
  return new;
end;
$function$;

revoke all on function public.jobs_track_correction_request() from public, anon, authenticated;

drop trigger if exists jobs_track_correction_request on public.jobs;
create trigger jobs_track_correction_request before insert or update on public.jobs
  for each row execute function public.jobs_track_correction_request();
