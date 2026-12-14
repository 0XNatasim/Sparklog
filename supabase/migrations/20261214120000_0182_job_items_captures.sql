-- 0182: keep the « Items » capture of a job for 30 days (V2.4.404).
--
-- Decision of the owner (2026-12-14): only the Items / « Inspections et appareils » capture is kept (not the Bilan),
-- 30 days, so managers can see it next to the installed products and download it. The picture lives in the PRIVATE
-- « items-captures » bucket under <user id>/<job id>/<uuid>.jpg. A retake adds a row (the newest one is the current
-- capture). When expires_at passes, cleanup_overtime_evidence removes the object and empties the row (storage_path null,
-- purged_at set). Nothing else is stored: no OCR text.

-- ── Storage ───────────────────────────────────────────────────────────────────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('items-captures', 'items-captures', false, 10485760, array['image/jpeg', 'image/png', 'image/webp']::text[])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- An employee uploads into their own folder (and may remove an object there if the row was refused); managers read.
drop policy if exists "items captures storage: employee upload" on storage.objects;
create policy "items captures storage: employee upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'items-captures' and (storage.foldername(name))[1] = (auth.uid())::text);
drop policy if exists "items captures storage: employee remove" on storage.objects;
create policy "items captures storage: employee remove" on storage.objects for delete to authenticated
  using (bucket_id = 'items-captures' and (storage.foldername(name))[1] = (auth.uid())::text);
drop policy if exists "items captures storage: manager read" on storage.objects;
create policy "items captures storage: manager read" on storage.objects for select to authenticated
  using (bucket_id = 'items-captures' and public.get_my_role() = 'manager');

-- ── Table ─────────────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.job_items_captures (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  job_date date not null,
  storage_path text unique,
  size_bytes integer not null check (size_bytes between 1 and 10485760),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 days'),
  purged_at timestamptz,
  constraint job_items_captures_path_or_purged check (storage_path is not null or purged_at is not null)
);
create index if not exists job_items_captures_job_idx on public.job_items_captures (job_id, created_at desc);
create index if not exists job_items_captures_date_idx on public.job_items_captures (job_date);
create index if not exists job_items_captures_expiry_idx on public.job_items_captures (expires_at) where purged_at is null;

alter table public.job_items_captures enable row level security;

drop policy if exists "job_items_captures: owner read" on public.job_items_captures;
create policy "job_items_captures: owner read" on public.job_items_captures
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "job_items_captures: manager read" on public.job_items_captures;
create policy "job_items_captures: manager read" on public.job_items_captures
  for select to authenticated using ((select public.get_my_role()) = 'manager');

revoke all on public.job_items_captures from anon, public, authenticated;
grant select on public.job_items_captures to authenticated;

-- Records the Items capture of one of the caller's jobs. Same « job can still change » rule as save_job_installed_items
-- (0181). The object must already be in the bucket, in <caller>/<job>/…; the same path twice returns the same row.
create or replace function public.save_job_items_capture(p_job_id uuid, p_path text, p_size integer)
returns uuid
language plpgsql security definer set search_path to 'public' as $function$
declare
  caller_id uuid := auth.uid();
  j public.jobs%rowtype;
  existing uuid;
  new_id uuid;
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
  if p_path is null or char_length(p_path) > 200
     or p_path not like caller_id::text || '/' || j.id::text || '/%'
     or p_path like '%..%' then
    raise exception using errcode = '23514', message = 'invalid_capture_path';
  end if;
  if p_size is null or p_size not between 1 and 10485760 then
    raise exception using errcode = '23514', message = 'invalid_capture_size';
  end if;

  select id into existing from public.job_items_captures where storage_path = p_path;
  if existing is not null then
    return existing;
  end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'items-captures' and o.name = p_path) then
    raise exception using errcode = 'P0002', message = 'capture_file_missing';
  end if;

  insert into public.job_items_captures (job_id, user_id, job_date, storage_path, size_bytes)
  values (j.id, caller_id, j.job_date, p_path, p_size)
  returning id into new_id;
  return new_id;
end;
$function$;

revoke all on function public.save_job_items_capture(uuid, text, integer) from public, anon;
grant execute on function public.save_job_items_capture(uuid, text, integer) to authenticated;
