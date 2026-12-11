-- 0181: comptes de dépenses (V2.4.393).
--
-- A manager turns the option on for the people of his choice (profiles.expenses_enabled; managers and the owner may always
-- enter their own). Such a person enters an expense (date, amount, description) with 1 to 5 receipts (photo or PDF) kept in
-- the PRIVATE « expense-receipts » bucket, in <user id>/<claim id>/<uuid>.<ext>. A manager approves or refuses it (with a
-- note). An approved claim is paid back on the employee's next talon posted in « Paie de la semaine » (non-taxable line
-- « Remboursement de dépenses »): the posted ledger row lists the claims it paid (payroll_period_ledger.expense_claim_ids)
-- and a trigger stamps them paid_period_end (cleared again if that week is re-posted without them or deleted).
--
-- Writes go only through the security-definer functions below (no table grant but select): the file must already be in the
-- caller's folder, the claim cannot be changed by its author once it is reviewed, and every step leaves an audit_log row.
-- Receipts are proof for the books: nothing purges them, and a manager cannot delete them.

alter table public.profiles
  add column if not exists expenses_enabled boolean not null default false;
-- Like km_apart_from_capture (0132): managers write it through the existing profile policy; the employee whitelist trigger
-- (0018) keeps employees out of it.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('expense-receipts', 'expense-receipts', false, 10485760,
        array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']::text[])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create table if not exists public.expense_claims (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  expense_date date not null,
  amount numeric(10, 2) not null check (amount > 0 and amount <= 10000),
  description text not null check (char_length(btrim(description)) between 3 and 500),
  receipt_paths text[] not null check (cardinality(receipt_paths) between 1 and 5),
  status text not null default 'pending' check (status in ('pending', 'approved', 'refused')),
  review_note text check (review_note is null or char_length(review_note) <= 500),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_by_name text,
  reviewed_at timestamptz,
  paid_period_end date,
  created_at timestamptz not null default now(),
  constraint expense_claims_paid_approved check (paid_period_end is null or status = 'approved')
);

create index if not exists expense_claims_user_idx on public.expense_claims (user_id, expense_date desc);
create index if not exists expense_claims_status_idx on public.expense_claims (status, created_at desc);

alter table public.expense_claims enable row level security;

drop policy if exists "expense_claims: read own or manager" on public.expense_claims;
create policy "expense_claims: read own or manager" on public.expense_claims for select to authenticated
  using (user_id = auth.uid() or public.get_my_role() = 'manager');

revoke all on public.expense_claims from anon, public, authenticated;
grant select on public.expense_claims to authenticated;

-- May the signed-in account enter its own expenses? Managers / owner always; anyone else when the option is on.
create or replace function public.expenses_allowed()
returns boolean
language sql stable security definer set search_path to 'public' as $$
  select exists (
    select 1 from public.profiles p
     where p.id = auth.uid() and p.is_paused = false
       and (p.expenses_enabled or p.role in ('manager', 'owner'))
  );
$$;
revoke all on function public.expenses_allowed() from public, anon;
grant execute on function public.expenses_allowed() to authenticated;

-- The author enters a claim. Idempotent by id (a retry after a lost answer returns the same claim).
create or replace function public.submit_expense_claim(
  p_id uuid, p_date date, p_amount numeric, p_description text, p_paths text[])
returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare
  caller uuid := auth.uid();
  today date := (now() at time zone 'America/Toronto')::date;
  clean text := btrim(coalesce(p_description, ''));
  existing public.expense_claims%rowtype;
  path text;
begin
  if caller is null then
    raise exception using errcode = '42501', message = 'authentication_required';
  end if;
  if p_id is null then
    raise exception using errcode = '23514', message = 'expense_invalid';
  end if;

  select * into existing from public.expense_claims c where c.id = p_id;
  if existing.id is not null then
    if existing.user_id <> caller then
      raise exception using errcode = '42501', message = 'expense_not_found';
    end if;
    return existing.id;
  end if;

  if not public.expenses_allowed() then
    raise exception using errcode = '42501', message = 'expenses_not_allowed';
  end if;
  if p_date is null or p_date > today or p_date < today - 365 then
    raise exception using errcode = '23514', message = 'expense_invalid_date';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > 10000 or p_amount <> round(p_amount, 2) then
    raise exception using errcode = '23514', message = 'expense_invalid_amount';
  end if;
  if char_length(clean) < 3 or char_length(clean) > 500 then
    raise exception using errcode = '23514', message = 'expense_description_required';
  end if;
  if p_paths is null or cardinality(p_paths) < 1 or cardinality(p_paths) > 5
     or cardinality(p_paths) <> (select count(distinct x) from unnest(p_paths) x) then
    raise exception using errcode = '23514', message = 'expense_receipt_required';
  end if;
  foreach path in array p_paths loop
    if path is null or path not like caller::text || '/' || p_id::text || '/%' then
      raise exception using errcode = '23514', message = 'expense_receipt_path';
    end if;
    if not exists (
      select 1 from storage.objects o
       where o.bucket_id = 'expense-receipts' and o.name = path
         and (o.owner_id = caller::text or o.owner = caller)
    ) then
      raise exception using errcode = 'P0002', message = 'expense_receipt_missing';
    end if;
  end loop;

  insert into public.expense_claims (id, user_id, expense_date, amount, description, receipt_paths)
  values (p_id, caller, p_date, p_amount, clean, p_paths);

  insert into public.audit_log (actor_id, actor_name, action, target_user_id, target_name, details)
  values (caller, public.audit_actor_name(caller), 'expense_submitted', caller, public.audit_actor_name(caller),
          jsonb_build_object('expense_id', p_id, 'expense_date', p_date, 'amount', p_amount, 'receipts', cardinality(p_paths)));
  return p_id;
end;
$$;
revoke all on function public.submit_expense_claim(uuid, date, numeric, text, text[]) from public, anon;
grant execute on function public.submit_expense_claim(uuid, date, numeric, text, text[]) to authenticated;

-- The author withdraws a claim not yet reviewed; returns its receipt paths (the app removes the objects).
create or replace function public.delete_own_expense_claim(p_id uuid)
returns text[]
language plpgsql security definer set search_path to 'public' as $$
declare
  caller uuid := auth.uid();
  claim public.expense_claims%rowtype;
begin
  select * into claim from public.expense_claims c where c.id = p_id and c.user_id = caller for update;
  if claim.id is null then
    raise exception using errcode = 'P0002', message = 'expense_not_found';
  end if;
  if claim.status <> 'pending' then
    raise exception using errcode = '55000', message = 'expense_already_reviewed';
  end if;
  delete from public.expense_claims c where c.id = claim.id;
  insert into public.audit_log (actor_id, actor_name, action, target_user_id, target_name, details)
  values (caller, public.audit_actor_name(caller), 'expense_withdrawn', caller, public.audit_actor_name(caller),
          jsonb_build_object('expense_id', claim.id, 'expense_date', claim.expense_date, 'amount', claim.amount));
  return claim.receipt_paths;
end;
$$;
revoke all on function public.delete_own_expense_claim(uuid) from public, anon;
grant execute on function public.delete_own_expense_claim(uuid) to authenticated;

-- A manager approves, refuses or puts back « à approuver » (not once paid on a posted talon).
create or replace function public.review_expense_claim(p_id uuid, p_status text, p_note text default null)
returns void
language plpgsql security definer set search_path to 'public' as $$
declare
  caller uuid := auth.uid();
  claim public.expense_claims%rowtype;
  note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if public.get_my_role() is distinct from 'manager' then
    raise exception using errcode = '42501', message = 'manager_role_required';
  end if;
  if p_status not in ('pending', 'approved', 'refused') then
    raise exception using errcode = '23514', message = 'expense_invalid_status';
  end if;
  if note is not null and char_length(note) > 500 then
    raise exception using errcode = '23514', message = 'expense_note_too_long';
  end if;
  select * into claim from public.expense_claims c where c.id = p_id for update;
  if claim.id is null then
    raise exception using errcode = 'P0002', message = 'expense_not_found';
  end if;
  if claim.paid_period_end is not null then
    raise exception using errcode = '55000', message = 'expense_already_paid';
  end if;

  update public.expense_claims c
     set status = p_status,
         review_note = case when p_status = 'pending' then null else note end,
         reviewed_by = case when p_status = 'pending' then null else caller end,
         reviewed_by_name = case when p_status = 'pending' then null else public.audit_actor_name(caller) end,
         reviewed_at = case when p_status = 'pending' then null else now() end
   where c.id = claim.id;

  insert into public.audit_log (actor_id, actor_name, action, target_user_id, target_name, details)
  values (caller, public.audit_actor_name(caller), 'expense_reviewed', claim.user_id, public.audit_actor_name(claim.user_id),
          jsonb_build_object('expense_id', claim.id, 'amount', claim.amount, 'from', claim.status, 'to', p_status, 'note', note));
end;
$$;
revoke all on function public.review_expense_claim(uuid, text, text) from public, anon;
grant execute on function public.review_expense_claim(uuid, text, text) to authenticated;

-- Paid on a talon: « Paie de la semaine › Comptabiliser » writes the claims the talon paid in expense_claim_ids; this trigger
-- stamps them (approved, of that employee, not paid on another week) and un-stamps those a re-post or a deletion drops.
alter table public.payroll_period_ledger
  add column if not exists expense_claim_ids uuid[] not null default '{}';

create or replace function public.mark_expense_claims_paid()
returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if tg_op = 'DELETE' then
    update public.expense_claims c set paid_period_end = null
     where c.user_id = old.user_id and c.paid_period_end = old.period_end;
    return old;
  end if;
  update public.expense_claims c set paid_period_end = null
   where c.user_id = new.user_id and c.paid_period_end = new.period_end
     and not (c.id = any(coalesce(new.expense_claim_ids, '{}'::uuid[])));
  update public.expense_claims c set paid_period_end = new.period_end
   where c.user_id = new.user_id and c.id = any(coalesce(new.expense_claim_ids, '{}'::uuid[]))
     and c.status = 'approved' and (c.paid_period_end is null or c.paid_period_end = new.period_end);
  return new;
end;
$$;
revoke all on function public.mark_expense_claims_paid() from public, anon, authenticated;

drop trigger if exists payroll_period_ledger_mark_expenses on public.payroll_period_ledger;
create trigger payroll_period_ledger_mark_expenses
  after insert or update of expense_claim_ids or delete on public.payroll_period_ledger
  for each row execute function public.mark_expense_claims_paid();

-- The bucket: the author writes in his own folder (when allowed) and reads it; managers read everything; the author removes
-- his own objects only while no reviewed claim points to them. Nobody else deletes a receipt.
drop policy if exists "expense receipts: insert own folder" on storage.objects;
drop policy if exists "expense receipts: read" on storage.objects;
drop policy if exists "expense receipts: delete own" on storage.objects;

create policy "expense receipts: insert own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'expense-receipts' and (storage.foldername(name))[1] = (auth.uid())::text
              and public.expenses_allowed());

create policy "expense receipts: read" on storage.objects for select to authenticated
  using (bucket_id = 'expense-receipts'
         and ((storage.foldername(name))[1] = (auth.uid())::text or public.get_my_role() = 'manager'));

create policy "expense receipts: delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'expense-receipts' and (storage.foldername(name))[1] = (auth.uid())::text
         and not exists (select 1 from public.expense_claims c
                          where objects.name = any(c.receipt_paths) and c.status <> 'pending'));
