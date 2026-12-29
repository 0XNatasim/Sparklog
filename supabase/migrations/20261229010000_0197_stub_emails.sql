-- 0197: envoi des talons de paie par courriel (V2.4.478).
--
-- Why: the owner wants each employee to receive their own talon as a plain PDF attachment, sent from the company's
-- Gmail address, as the previous payroll software did. The PDF is built by the Edge Function send_pay_stubs from the
-- talon kept in payroll_period_ledger (never from data sent by the browser), so a person can only get their own.
--
-- The Gmail « mot de passe d'application » is a Supabase Vault secret (like the NAS and the bank accounts). The table
-- that indexes it has no policy and no grant: the browser never reads it, and only the service role can get the password.
--   set_stub_email_account(address, password) — owner only, audited (never the password); empty address = disconnect;
--   stub_email_account()                      — owner only: the address, and when the test email went out;
--   stub_email_week(period_end)               — owner only: who has a kept talon that week, their address, last sending;
--   stub_email_credentials / claim_stub_email / finish_stub_email / stub_email_tested — service role only.
-- One row per attempt in payroll_stub_emails. A talon already sent (or whose sending never reported back) is never
-- claimed again without p_resend, so a double click or a lost response cannot email someone twice. Replayable.

create table if not exists public.stub_email_settings (
  id boolean primary key default true check (id),
  address text,
  secret_id uuid,
  tested_at timestamptz,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);
alter table public.stub_email_settings enable row level security;
revoke all on table public.stub_email_settings from public, anon, authenticated;

create table if not exists public.payroll_stub_emails (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  period_end date not null,
  email text not null,
  status text not null default 'sending' check (status in ('sending', 'sent', 'failed', 'unknown')),
  error text,
  talon_hash text not null,
  sent_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index if not exists payroll_stub_emails_week_idx on public.payroll_stub_emails (period_end, user_id, created_at desc);
alter table public.payroll_stub_emails enable row level security;
revoke all on table public.payroll_stub_emails from public, anon, authenticated;

-- An address that can receive mail (old employees have a « …@….invalid » placeholder).
create or replace function public.is_deliverable_email(p_email text)
returns boolean language sql immutable set search_path to 'public' as $function$
  select coalesce(btrim(p_email) ~ '^[^@[:space:],;<>"]+@[^@[:space:],;<>"]+\.[^@[:space:],;<>".]+$'
                  and btrim(p_email) !~* '\.(invalid|test|local|example)$', false);
$function$;

create or replace function public.set_stub_email_account(p_address text, p_password text)
returns boolean
language plpgsql security definer set search_path to 'public' as $function$
declare
  addr text := nullif(lower(btrim(coalesce(p_address, ''))), '');
  pass text := nullif(regexp_replace(coalesce(p_password, ''), '\s', '', 'g'), '');
  sid uuid;
begin
  if not public.is_privileged() then
    raise exception using errcode = '42501', message = 'Not authorized';
  end if;
  if addr is not null and not public.is_deliverable_email(addr) then
    raise exception using errcode = '23514', message = 'invalid_email';
  end if;
  if addr is not null and (pass is null or pass !~ '^[A-Za-z]{16}$') then
    raise exception using errcode = '23514', message = 'invalid_app_password';
  end if;
  insert into public.stub_email_settings (id) values (true) on conflict (id) do nothing;
  select s.secret_id into sid from public.stub_email_settings s where s.id for update;
  if addr is null then
    update public.stub_email_settings set address = null, secret_id = null, tested_at = null, updated_at = now(), updated_by = auth.uid() where id;
    if sid is not null then delete from vault.secrets where id = sid; end if;
  else
    if sid is null then
      delete from vault.secrets where name = 'sparklog_stub_email'; -- stale secret, if any
      sid := vault.create_secret(pass, 'sparklog_stub_email', 'Mot de passe d''application Gmail (envoi des talons) — Sparklog');
    else
      perform vault.update_secret(sid, pass);
    end if;
    update public.stub_email_settings set address = addr, secret_id = sid, tested_at = null, updated_at = now(), updated_by = auth.uid() where id;
  end if;
  insert into public.audit_log (actor_id, actor_name, action, details)
  values (auth.uid(), (select full_name from public.profiles where id = auth.uid()), 'stub_email_account',
          jsonb_build_object('cleared', addr is null));
  return addr is not null;
end;
$function$;

create or replace function public.stub_email_account()
returns table(address text, tested_at timestamptz)
language plpgsql stable security definer set search_path to 'public' as $function$
#variable_conflict use_column
begin
  if not public.is_privileged() then
    raise exception using errcode = '42501', message = 'Not authorized';
  end if;
  return query select s.address, s.tested_at from public.stub_email_settings s where s.id and s.secret_id is not null;
end;
$function$;

-- The week's kept talons (imported_talon written by « Comptabiliser »; an imported old stub was already given by Dynacom).
create or replace function public.stub_email_week(p_period_end date)
returns table(user_id uuid, full_name text, email text, deliverable boolean, talon jsonb,
              status text, sent_to text, error text, attempted_at timestamptz, last_sent_at timestamptz, changed boolean)
language plpgsql stable security definer set search_path to 'public' as $function$
#variable_conflict use_column
begin
  if not public.is_privileged() then
    raise exception using errcode = '42501', message = 'Not authorized';
  end if;
  return query
    select l.user_id, p.full_name, btrim(p.email), public.is_deliverable_email(p.email), l.imported_talon,
           case when e.status = 'sending' and e.created_at < now() - interval '3 minutes' then 'unknown' else e.status end,
           e.email, e.error, e.created_at, s.finished_at,
           coalesce(s.talon_hash <> md5(l.imported_talon::text), false)
      from public.payroll_period_ledger l
      join public.profiles p on p.id = l.user_id
      left join lateral (select x.* from public.payroll_stub_emails x
                          where x.user_id = l.user_id and x.period_end = l.period_end
                          order by x.created_at desc limit 1) e on true
      left join lateral (select x.finished_at, x.talon_hash from public.payroll_stub_emails x
                          where x.user_id = l.user_id and x.period_end = l.period_end and x.status = 'sent'
                          order by x.created_at desc limit 1) s on true
     where l.period_end = p_period_end and l.imported_talon->'header'->>'source' = 'calcul'
     order by p.full_name;
end;
$function$;

create or replace function public.stub_email_credentials()
returns table(address text, password text, tested_at timestamptz)
language sql stable security definer set search_path to 'public' as $function$
  select s.address, d.decrypted_secret, s.tested_at
    from public.stub_email_settings s join vault.decrypted_secrets d on d.id = s.secret_id
   where s.id and s.address is not null;
$function$;

create or replace function public.stub_email_tested(p_address text)
returns void language sql security definer set search_path to 'public' as $function$
  update public.stub_email_settings set tested_at = now() where id and address = p_address;
$function$;

-- Reserve one sending. Returns { id, email, name, talon } or { skipped: reason }.
create or replace function public.claim_stub_email(p_user_id uuid, p_period_end date, p_actor uuid, p_resend boolean default false)
returns jsonb
language plpgsql security definer set search_path to 'public' as $function$
declare
  v_talon jsonb;
  v_email text;
  v_name text;
  v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('stub_email:' || p_user_id::text || ':' || p_period_end::text, 0));
  select l.imported_talon, btrim(p.email), p.full_name into v_talon, v_email, v_name
    from public.payroll_period_ledger l join public.profiles p on p.id = l.user_id
   where l.user_id = p_user_id and l.period_end = p_period_end and l.imported_talon->'header'->>'source' = 'calcul'
   order by l.tax_year desc limit 1;
  if v_talon is null then return jsonb_build_object('skipped', 'no_talon'); end if;
  if not public.is_deliverable_email(v_email) then return jsonb_build_object('skipped', 'no_email'); end if;
  if exists (select 1 from public.payroll_stub_emails e where e.user_id = p_user_id and e.period_end = p_period_end
              and e.status = 'sending' and e.created_at > now() - interval '3 minutes') then
    return jsonb_build_object('skipped', 'in_progress');
  end if;
  if not coalesce(p_resend, false) and exists (select 1 from public.payroll_stub_emails e
      where e.user_id = p_user_id and e.period_end = p_period_end and e.status in ('sent', 'sending', 'unknown')) then
    return jsonb_build_object('skipped', 'already_sent');
  end if;
  insert into public.payroll_stub_emails (user_id, period_end, email, talon_hash, sent_by)
  values (p_user_id, p_period_end, v_email, md5(v_talon::text), p_actor) returning id into v_id;
  return jsonb_build_object('id', v_id, 'email', v_email, 'name', v_name, 'talon', v_talon);
end;
$function$;

create or replace function public.finish_stub_email(p_id uuid, p_status text, p_error text default null)
returns void
language plpgsql security definer set search_path to 'public' as $function$
begin
  update public.payroll_stub_emails set status = p_status, error = left(p_error, 200), finished_at = now()
   where id = p_id and status = 'sending';
  if found and p_status = 'sent' then
    insert into public.audit_log (actor_id, actor_name, action, target_user_id, target_name, details)
    select e.sent_by, a.full_name, 'stub_email_sent', e.user_id, p.full_name, jsonb_build_object('period_end', e.period_end)
      from public.payroll_stub_emails e join public.profiles p on p.id = e.user_id left join public.profiles a on a.id = e.sent_by
     where e.id = p_id;
  end if;
end;
$function$;

revoke all on function public.is_deliverable_email(text) from public, anon, authenticated;
revoke all on function public.set_stub_email_account(text, text) from public, anon;
revoke all on function public.stub_email_account() from public, anon;
revoke all on function public.stub_email_week(date) from public, anon;
revoke all on function public.stub_email_credentials() from public, anon, authenticated;
revoke all on function public.stub_email_tested(text) from public, anon, authenticated;
revoke all on function public.claim_stub_email(uuid, date, uuid, boolean) from public, anon, authenticated;
revoke all on function public.finish_stub_email(uuid, text, text) from public, anon, authenticated;
grant execute on function public.set_stub_email_account(text, text) to authenticated;
grant execute on function public.stub_email_account() to authenticated;
grant execute on function public.stub_email_week(date) to authenticated;
grant execute on function public.stub_email_credentials() to service_role;
grant execute on function public.stub_email_tested(text) to service_role;
grant execute on function public.claim_stub_email(uuid, date, uuid, boolean) to service_role;
grant execute on function public.finish_stub_email(uuid, text, text) to service_role;
