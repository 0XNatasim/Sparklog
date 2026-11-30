-- 0169: the proof reader learns from its mistakes (V2.4.350).
--
-- 1. overtime_reading_log: for each reading of the NEW overtime form, what the reader saw and answered — the positions of the selected
--    circles, the numeric choice lines and the form's own question headings (static text of the form, never anything typed by a person),
--    and the two minutes it read. A failed reading can then be replayed offline as a test, without the picture.
--    Only the Edge function (service role) writes it; managers read it.
-- 2. correct_proof_reading(): a manager looks at the capture and types what it really shows. The proof takes those minutes at once and
--    the log keeps both (what the reader said, what the manager said) = a labelled case, and a measure of the reader's error rate.
-- Replayable.

create table if not exists public.overtime_reading_log (
  evidence_id uuid primary key references public.overtime_evidence(id) on delete cascade,
  form_kind text,
  read_client integer check (read_client is null or read_client between 0 and 9999),
  read_return integer check (read_return is null or read_return between 0 and 9999),
  circles jsonb not null default '[]'::jsonb check (jsonb_typeof(circles) = 'array' and jsonb_array_length(circles) <= 40),
  lines jsonb not null default '[]'::jsonb check (jsonb_typeof(lines) = 'array' and jsonb_array_length(lines) <= 120),
  reads integer not null default 1,
  corrected_client integer check (corrected_client is null or corrected_client between 0 and 9999),
  corrected_return integer check (corrected_return is null or corrected_return between 0 and 9999),
  corrected_by uuid,
  corrected_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.overtime_reading_log enable row level security;

drop policy if exists "reading log: manager read" on public.overtime_reading_log;
create policy "reading log: manager read" on public.overtime_reading_log
  for select to authenticated
  using (public.get_my_role() = 'manager');

-- No write right for the browser: the Edge function writes with the service role, corrections go through the function below.
revoke all on public.overtime_reading_log from public, anon, authenticated;
grant select on public.overtime_reading_log to authenticated;

create or replace function public.correct_proof_reading(p_evidence_id uuid, p_client integer, p_return integer)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  actor_id uuid := auth.uid();
  proof public.overtime_evidence%rowtype;
  person_name text;
begin
  if actor_id is null or public.get_my_role() is distinct from 'manager' then
    raise exception using errcode = '42501', message = 'manager_role_required';
  end if;
  if (p_client is not null and (p_client < 0 or p_client > 9999)) or (p_return is not null and (p_return < 0 or p_return > 9999)) then
    raise exception using errcode = '23514', message = 'invalid_minutes';
  end if;

  select * into proof from public.overtime_evidence where id = p_evidence_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'evidence_not_found';
  end if;
  -- Only a reading of the overtime form is corrected: a text message, a wrong document or a proof still waiting in the queue is not.
  if proof.ocr_status not in ('processed', 'needs_review', 'failed') then
    raise exception using errcode = '23514', message = 'proof_not_correctable';
  end if;

  -- The case is kept even for a proof read before this log existed: what the reader had said is the current value.
  insert into public.overtime_reading_log (evidence_id, form_kind, read_client, read_return, corrected_client, corrected_return, corrected_by, corrected_at)
  values (proof.id, proof.form_kind, proof.proof_client_minutes, proof.proof_return_minutes, p_client, p_return, actor_id, now())
  on conflict (evidence_id) do update
    set corrected_client = excluded.corrected_client,
        corrected_return = excluded.corrected_return,
        corrected_by = excluded.corrected_by,
        corrected_at = excluded.corrected_at,
        updated_at = now();

  update public.overtime_evidence
     set proof_client_minutes = p_client,
         proof_return_minutes = p_return,
         ocr_status = 'processed',
         proof_read_at = coalesce(proof_read_at, now())
   where id = proof.id;

  select p.full_name into person_name from public.profiles p where p.id = proof.user_id;
  insert into public.audit_log (actor_id, actor_name, action, target_user_id, target_name, job_id, details)
  values (actor_id, public.audit_actor_name(actor_id), 'proof_reading_corrected', proof.user_id, person_name, proof.job_id,
          jsonb_build_object('job_date', proof.job_date,
                             'client_before', proof.proof_client_minutes, 'client_after', p_client,
                             'return_before', proof.proof_return_minutes, 'return_after', p_return));
end;
$function$;

revoke all on function public.correct_proof_reading(uuid, integer, integer) from public, anon;
grant execute on function public.correct_proof_reading(uuid, integer, integer) to authenticated;
