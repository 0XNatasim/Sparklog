-- 0177: un entrepôt est un groupe MARQUÉ « entrepôt » (V2.4.379).
--
-- Why: Équipe › Employés has separate tabs Entrepôts, Zones and Groupes. Until now an entrepôt was just a group (0114) that the
-- minimum-stock screens happened to use. employee_groups.is_warehouse tells them apart: the Entrepôts tab and the entrepôt list of an
-- employee card show the marked ones, the Groupes tab the others. Catch-up: every group that already has minimum-stock lines
-- (inventory_min_ratios) or a name starting with « Entrepôt » is a warehouse. Managers write it through the existing group policy. Replayable.
alter table public.employee_groups add column if not exists is_warehouse boolean not null default false;

update public.employee_groups g
set is_warehouse = true
where not g.is_warehouse
  and (exists (select 1 from public.inventory_min_ratios r where r.group_id = g.id)
       or lower(btrim(g.name)) ~ '^entrep');
