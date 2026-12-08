-- 070 : date de début de la facturation dans l'application.
--
-- Sans elle, la première génération reprenait comme « prestations tardives »
-- toutes les visites terminées depuis le début du projet, alors qu'elles ont
-- été facturées sur papier. Ce qui précède `facturer_depuis` n'est jamais
-- repris. Colonne seule : la composition du brouillon en tient compte, et les
-- procédures de la 069 sont inchangées.
alter table public.facturation_parametres
  add column if not exists facturer_depuis date;
comment on column public.facturation_parametres.facturer_depuis is
  'Première date de prestation facturable ; antérieur = facturé hors application.';
