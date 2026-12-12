-- 0181: products installed on each job, read from the « Items » tab of the Field Service work order (V2.4.395).
--
-- Per-employee option « Capture des produits installés » (profiles.installed_items_capture, default false = nothing
-- changes): when it is on, Auto-fill first asks for the Items capture (« 7/7 Thermostat plinthe et convecteur 4000W »),
-- then the Bilan capture as before. The browser reads the capture (same OCR as Auto-fill), the employee checks the
-- quantities, and the list is sent once the job is saved, like the foreman's note.
-- Like km_apart_from_capture (0132): managers write the flag through the existing profile policy and the employee
-- whitelist trigger keeps employees out of it.
--
-- job_installed_items: one row per product of a job. `code` = inventory code (EQ000016…) when the name is known, else
-- null (never guessed). `done` / `planned` = the « fait / prévu » counter of the bar. `from_capture` = false when the
-- employee typed the list because the capture could not be read. Read: the employee (own rows) and managers. No direct
-- write: save_job_installed_items replaces the list of one job.

alter table public.profiles
  add column if not exists installed_items_capture boolean not null default false;

create table if not exists public.job_installed_items (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  job_date date not null,
  position smallint not null check (position between 1 and 40),
  code text check (code is null or code ~ '^EQ[0-9]{6}$'),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  done smallint not null check (done between 0 and 999),
  planned smallint not null check (planned between 0 and 999),
  from_capture boolean not null default true,
  created_at timestamptz not null default now(),
  unique (job_id, position)
);
create index if not exists job_installed_items_user_date_idx on public.job_installed_items (user_id, job_date);

alter table public.job_installed_items enable row level security;

drop policy if exists "job_installed_items: owner read" on public.job_installed_items;
create policy "job_installed_items: owner read" on public.job_installed_items
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "job_installed_items: manager read" on public.job_installed_items;
create policy "job_installed_items: manager read" on public.job_installed_items
  for select to authenticated using ((select public.get_my_role()) = 'manager');

revoke all on public.job_installed_items from anon, public, authenticated;
grant select on public.job_installed_items to authenticated;

-- Replaces the installed products of one of the caller's jobs. Allowed while the job can still change: saved / updated,
-- or submitted in the 15 minutes after it was last written (the list is sent right after save_own_job, which can submit).
-- p_items: [{ "code": "EQ000016" | null, "name": "...", "done": 7, "planned": 7 }], at most 40.
create or replace function public.save_job_installed_items(p_job_id uuid, p_items jsonb, p_from_capture boolean default true)
returns integer
language plpgsql security definer set search_path to 'public' as $function$
declare
  caller_id uuid := auth.uid();
  j public.jobs%rowtype;
  item jsonb;
  pos integer := 0;
  v_code text;
  v_name text;
  v_done integer;
  v_planned integer;
begin
  if caller_id is null then
    raise exception using errcode = '42501', message = 'authentication_required';
  end if;
  select * into j from public.jobs where id = p_job_id for update;
  if j.id is null or j.user_id <> caller_id then
    raise exception using errcode = 'P0002', message = 'job_not_found';
  end if;
  if j.exported_to_sheet or not (
       (j.status in ('saved', 'updated') and not j.locked)
       or (j.status = 'submitted' and j.updated_at > now() - interval '15 minutes')) then
    raise exception using errcode = '55000', message = 'job_not_editable';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 40 then
    raise exception using errcode = '23514', message = 'installed_items_invalid';
  end if;

  delete from public.job_installed_items where job_id = j.id;
  for item in select value from jsonb_array_elements(p_items) loop
    pos := pos + 1;
    v_code := nullif(upper(btrim(coalesce(item->>'code', ''))), '');
    v_name := btrim(coalesce(item->>'name', ''));
    begin
      v_done := (item->>'done')::integer;
      v_planned := (item->>'planned')::integer;
    exception when others then
      raise exception using errcode = '23514', message = 'installed_items_invalid';
    end;
    if (v_code is not null and v_code !~ '^EQ[0-9]{6}$') or char_length(v_name) not between 1 and 120
       or v_done is null or v_planned is null or v_done not between 0 and 999 or v_planned not between 0 and 999 then
      raise exception using errcode = '23514', message = 'installed_items_invalid';
    end if;
    insert into public.job_installed_items (job_id, user_id, job_date, position, code, name, done, planned, from_capture)
    values (j.id, caller_id, j.job_date, pos, v_code, v_name, v_done, v_planned, coalesce(p_from_capture, true));
  end loop;
  return pos;
end;
$function$;

revoke all on function public.save_job_installed_items(uuid, jsonb, boolean) from public, anon;
grant execute on function public.save_job_installed_items(uuid, jsonb, boolean) to authenticated;
