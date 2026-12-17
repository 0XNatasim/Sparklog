-- 0185: why fewer products were installed than planned (V2.4.427).
--
-- On the Field Service « Items » tab a grey bar « 9/10 » means one product was not used. Often it was installed but
-- could not be scanned (synchronisation error): the employee calls a foreman, who adds it later (owner, 2026-12-16).
-- Sparklog now asks the employee, for each product with done < planned: « sync » = a product could not be scanned
-- (a foreman adds it), « ok » = the count is right. The answer is kept with the product; null for a product with
-- done >= planned (and for lists saved before this migration). With « sync » the employee also says how many are
-- missing (`missing`, 1 to planned − done); the quantity read (done) is never changed.
--
-- save_job_installed_items (0181) is recreated: same rules, plus `shortfall` and `missing` read from each item (kept
-- only when done < planned; any other value than sync / ok, or « sync » without a missing count from 1 to
-- planned − done = installed_items_invalid). The app sends the answer; an older app sends none (null). Rerunnable.

alter table public.job_installed_items
  add column if not exists shortfall text;
alter table public.job_installed_items
  add column if not exists missing smallint;

alter table public.job_installed_items
  drop constraint if exists job_installed_items_shortfall_check;
alter table public.job_installed_items
  add constraint job_installed_items_shortfall_check
  check (shortfall is null or (shortfall in ('sync', 'ok') and done < planned));

alter table public.job_installed_items
  drop constraint if exists job_installed_items_missing_check;
alter table public.job_installed_items
  add constraint job_installed_items_missing_check
  check (missing is null or (shortfall = 'sync' and missing between 1 and planned - done));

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
  v_shortfall text;
  v_missing integer;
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
    v_shortfall := nullif(lower(btrim(coalesce(item->>'shortfall', ''))), '');
    begin
      v_done := (item->>'done')::integer;
      v_planned := (item->>'planned')::integer;
      v_missing := nullif(item->>'missing', '')::integer;
    exception when others then
      raise exception using errcode = '23514', message = 'installed_items_invalid';
    end;
    if (v_code is not null and v_code !~ '^EQ[0-9]{6}$') or char_length(v_name) not between 1 and 120
       or v_done is null or v_planned is null or v_done not between 0 and 999 or v_planned not between 0 and 999
       or (v_shortfall is not null and v_shortfall not in ('sync', 'ok')) then
      raise exception using errcode = '23514', message = 'installed_items_invalid';
    end if;
    if v_done >= v_planned then
      v_shortfall := null;
    end if;
    if v_shortfall is distinct from 'sync' then
      v_missing := null;
    elsif v_missing is null or v_missing not between 1 and v_planned - v_done then
      raise exception using errcode = '23514', message = 'installed_items_invalid';
    end if;
    insert into public.job_installed_items (job_id, user_id, job_date, position, code, name, done, planned, from_capture, shortfall, missing)
    values (j.id, caller_id, j.job_date, pos, v_code, v_name, v_done, v_planned, coalesce(p_from_capture, true), v_shortfall, v_missing);
  end loop;
  return pos;
end;
$function$;

revoke all on function public.save_job_installed_items(uuid, jsonb, boolean) from public, anon;
grant execute on function public.save_job_installed_items(uuid, jsonb, boolean) to authenticated;
