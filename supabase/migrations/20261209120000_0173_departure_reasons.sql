-- « Embauche / départ »: one mark per Service Canada ROE reason code (block 16), so the relevé d'emploi can be pre-filled.
-- The two existing values stay (`mise_a_pied` = code A, `depart` = the older generic mark without a code).
alter table public.profiles drop constraint if exists profiles_departure_status_chk;
alter table public.profiles add constraint profiles_departure_status_chk
  check (departure_status is null or departure_status in (
    'mise_a_pied', 'depart',
    'greve', 'maladie', 'depart_volontaire', 'maternite', 'retraite', 'travail_partage',
    'apprentissage', 'autre', 'congediement', 'conge', 'conge_parental', 'compassion'
  ));
