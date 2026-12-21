-- 0192: dépôt direct de la paie (V2.4.458).
--
-- Why: the owner wants Sparklog to produce the bank's direct-deposit file for the week's pay, as the previous payroll
-- software did. Every Canadian bank reads the Payments Canada Standard 005 file (1 464-character records); Sparklog
-- builds it in the browser from the comptabilisé week (src/lib/direct-deposit.js).
--
-- Employee bank accounts are as sensitive as the NAS: each one is a Supabase Vault secret (encrypted, key outside
-- the database), indexed by employee_sensitive.bank_secret_id, like the NAS since 0102. RPC-only, owner only
-- (is_privileged = manager role + 2FA), every change and every export audited (never the value):
--   set_bank_account(target, institution 3 digits, transit 5 digits, account 1–12 digits) — empty institution = remove;
--   bank_account_masked(target) — « 815-30001-•••567 » for the employee card;
--   export_deposit_accounts(user_ids, reason) — the accounts of a pay file, reason ≥ 10 chars, 10 / hour, 500 max.
-- The employer's part of the file (bank, originator number, processing centre, account for returns) lives in
-- payroll_employer_settings (manager read / write, 0083); next_deposit_file_number() hands out the file creation number
-- (1 → 9999 → 1, Standard 005 A-04), owner only. Replayable.

alter table public.employee_sensitive add column if not exists bank_secret_id uuid;

alter table public.payroll_employer_settings
  add column if not exists deposit_bank text,
  add column if not exists deposit_originator_id text,
  add column if not exists deposit_data_centre text,
  add column if not exists deposit_short_name text,
  add column if not exists deposit_return_institution text,
  add column if not exists deposit_return_transit text,
  add column if not exists deposit_return_account text,
  add column if not exists deposit_file_number integer not null default 0;

comment on column public.payroll_employer_settings.deposit_bank is 'Bank receiving the direct-deposit file: desjardins, bnc, rbc, td, bmo.';
comment on column public.payroll_employer_settings.deposit_originator_id is 'Originator number given by the bank (Standard 005 A-03, 10 characters).';
comment on column public.payroll_employer_settings.deposit_data_centre is 'Destination data / processing centre (Standard 005 A-06, 5 digits).';
comment on column public.payroll_employer_settings.deposit_file_number is 'Last file creation number used (Standard 005 A-04).';

-- set_bank_account: owner only, digits only, audited (never the value); writes the secret.
create or replace function public.set_bank_account(target uuid, p_institution text, p_transit text, p_account text)
returns boolean
language plpgsql security definer set search_path to 'public' as $function$
declare
  inst text := nullif(regexp_replace(coalesce(p_institution, ''), '\D', '', 'g'), '');
  tr text := nullif(regexp_replace(coalesce(p_transit, ''), '\D', '', 'g'), '');
  acct text := nullif(regexp_replace(coalesce(p_account, ''), '\D', '', 'g'), '');
  payload text;
  sid uuid;
begin
  if not public.is_privileged() then
    raise exception using errcode = '42501', message = 'Not authorized to edit sensitive data';
  end if;
  if target is null or not exists (select 1 from public.profiles p where p.id = target) then
    raise exception using errcode = 'P0002', message = 'employee_not_found';
  end if;
  if inst is not null and (inst !~ '^[0-9]{3}$' or tr is null or tr !~ '^[0-9]{5}$' or acct is null or acct !~ '^[0-9]{1,12}$') then
    raise exception using errcode = '23514', message = 'invalid_bank_account';
  end if;
  payload := case when inst is null then null else jsonb_build_object('institution', inst, 'transit', tr, 'account', acct)::text end;
  insert into public.employee_sensitive (user_id, updated_at) values (target, now())
  on conflict (user_id) do nothing;
  select s.bank_secret_id into sid from public.employee_sensitive s where s.user_id = target for update;
  if payload is null then
    update public.employee_sensitive set bank_secret_id = null, updated_at = now() where user_id = target;
    if sid is not null then delete from vault.secrets where id = sid; end if;
  elsif sid is null then
    delete from vault.secrets where name = 'sparklog_bank_' || target::text; -- stale secret, if any
    sid := vault.create_secret(payload, 'sparklog_bank_' || target::text, 'Compte bancaire employé (dépôt direct) — Sparklog');
    update public.employee_sensitive set bank_secret_id = sid, updated_at = now() where user_id = target;
  else
    perform vault.update_secret(sid, payload);
    update public.employee_sensitive set updated_at = now() where user_id = target;
  end if;
  insert into public.audit_log (actor_id, actor_name, action, target_user_id, target_name, details)
  values (auth.uid(), (select full_name from public.profiles where id = auth.uid()), 'bank_account_update',
          target, (select full_name from public.profiles where id = target),
          jsonb_build_object('cleared', payload is null));
  return payload is not null;
end;
$function$;

-- bank_account_masked: owner only; the institution, the transit and the last 3 digits of the account.
create or replace function public.bank_account_masked(target uuid)
returns text
language plpgsql stable security definer set search_path to 'public' as $function$
declare v jsonb;
begin
  if not public.is_privileged() then return null; end if;
  select d.decrypted_secret::jsonb into v
    from public.employee_sensitive s join vault.decrypted_secrets d on d.id = s.bank_secret_id
   where s.user_id = target;
  if v is null then return null; end if;
  return (v->>'institution') || '-' || (v->>'transit') || '-•••' || right(v->>'account', 3);
end;
$function$;

-- export_deposit_accounts: owner only, written reason, 10 / hour, 500 max, audited.
create or replace function public.export_deposit_accounts(p_user_ids uuid[], p_reason text)
returns table(user_id uuid, institution text, transit text, account text)
language plpgsql security definer set search_path to 'public' as $function$
#variable_conflict use_column
declare
  caller_id uuid := auth.uid();
  reason text := btrim(coalesce(p_reason, ''));
  recent integer;
  found integer;
begin
  if not public.is_privileged() then
    raise exception using errcode = '42501', message = 'Not authorized to view sensitive data';
  end if;
  if length(reason) < 10 then
    raise exception using errcode = '23514', message = 'export_reason_required';
  end if;
  if p_user_ids is null or cardinality(p_user_ids) = 0 then
    return;
  end if;
  if cardinality(p_user_ids) > 500 then
    raise exception using errcode = '23514', message = 'too_many_employees';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('bank_bulk_export:' || caller_id::text, 0));
  select count(*) into recent from public.audit_log a
   where a.actor_id = caller_id and a.action = 'bank_bulk_export'
     and a.created_at > now() - interval '1 hour';
  if recent >= 10 then
    raise exception using errcode = 'P0001', message = 'bank_export_rate_limited';
  end if;
  select count(*) into found from public.employee_sensitive s
   where s.user_id = any(p_user_ids) and s.bank_secret_id is not null;
  insert into public.audit_log (actor_id, actor_name, action, details)
  values (caller_id, (select full_name from public.profiles where id = caller_id), 'bank_bulk_export',
          jsonb_build_object('reason', left(reason, 500), 'requested', cardinality(p_user_ids), 'returned', found,
                             'purpose', 'direct_deposit_file'));
  return query
    select s.user_id, (d.decrypted_secret::jsonb)->>'institution', (d.decrypted_secret::jsonb)->>'transit',
           (d.decrypted_secret::jsonb)->>'account'
      from public.employee_sensitive s join vault.decrypted_secrets d on d.id = s.bank_secret_id
     where s.user_id = any(p_user_ids);
end;
$function$;

-- next_deposit_file_number: owner only; the next file creation number (1 → 9999 → 1), audited.
create or replace function public.next_deposit_file_number()
returns integer
language plpgsql security definer set search_path to 'public' as $function$
declare n integer;
begin
  if not public.is_privileged() then
    raise exception using errcode = '42501', message = 'Not authorized';
  end if;
  update public.payroll_employer_settings
     set deposit_file_number = (coalesce(deposit_file_number, 0) % 9999) + 1
   where id = true
  returning deposit_file_number into n;
  if n is null then raise exception using errcode = 'P0002', message = 'employer_settings_missing'; end if;
  insert into public.audit_log (actor_id, actor_name, action, details)
  values (auth.uid(), (select full_name from public.profiles where id = auth.uid()), 'deposit_file_number',
          jsonb_build_object('file_number', n));
  return n;
end;
$function$;

-- Deleting a vault row (employee deleted: profiles → cascade) deletes its secrets too (NAS and bank account).
create or replace function public.employee_sensitive_drop_secret()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
begin
  if old.nas_secret_id is not null then delete from vault.secrets where id = old.nas_secret_id; end if;
  if old.bank_secret_id is not null then delete from vault.secrets where id = old.bank_secret_id; end if;
  return old;
end;
$function$;

revoke all on function public.set_bank_account(uuid, text, text, text) from public, anon;
revoke all on function public.bank_account_masked(uuid) from public, anon;
revoke all on function public.export_deposit_accounts(uuid[], text) from public, anon;
revoke all on function public.next_deposit_file_number() from public, anon;
revoke all on function public.employee_sensitive_drop_secret() from public, anon, authenticated;
grant execute on function public.set_bank_account(uuid, text, text, text) to authenticated;
grant execute on function public.bank_account_masked(uuid) to authenticated;
grant execute on function public.export_deposit_accounts(uuid[], text) to authenticated;
grant execute on function public.next_deposit_file_number() to authenticated;
