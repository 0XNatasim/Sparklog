-- 0171: parking above $20 is accepted, but never paid above $20 a day (V2.4.361).
-- Before: the trigger refused any receipt that took the day above $20 (the employee could not save the job).
-- Now: `amount` is what is PAID (clamped so the day never goes above $20), `claimed_amount` keeps what the employee typed.
-- Replayable.

alter table public.parking_receipts add column if not exists claimed_amount numeric check (claimed_amount is null or claimed_amount >= 0);
comment on column public.parking_receipts.claimed_amount is 'Total typed by the employee from the receipts; amount is the part that is paid (daily maximum $20).';
update public.parking_receipts set claimed_amount = amount where claimed_amount is null;

create or replace function public.enforce_daily_parking_cap()
returns trigger language plpgsql as $$
declare daily_total numeric;
begin
  -- A change that does not touch the amount (job date / owner only) keeps the claim as it is.
  if tg_op = 'UPDATE' and new.amount is not distinct from old.amount then
    return new;
  end if;
  new.claimed_amount := new.amount;
  select coalesce(sum(amount), 0) into daily_total
  from public.parking_receipts
  where user_id = new.user_id and job_date = new.job_date and id <> new.id;
  new.amount := least(new.amount, greatest(0, 20 - daily_total));
  return new;
end;
$$;
