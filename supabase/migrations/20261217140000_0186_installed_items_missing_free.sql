-- 0186: the employee types how many are missing (V2.4.429).
--
-- 0185 kept `missing` between 1 and planned − done (buttons 1 … gap). Owner, 2026-12-17: « je vois le 1 mais ça
-- pourrait être 2 … mettre une case où l'on peut mettre le bon chiffre ». The app now shows a number box; the count
-- may exceed planned − done (a product installed beyond the gap but not scanned). Range: 1 to 999 (same bound as
-- done / planned). Still only with « sync »; done is never changed. Rerunnable.

alter table public.job_installed_items
  drop constraint if exists job_installed_items_missing_check;
alter table public.job_installed_items
  add constraint job_installed_items_missing_check
  check (missing is null or (shortfall = 'sync' and missing between 1 and 999));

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
    elsif v_missing is null or v_missing not between 1 and 999 then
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
