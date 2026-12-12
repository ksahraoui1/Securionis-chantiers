-- 071 : chaque contrôleur accède à tous les chantiers de son entreprise.
--
-- L'accès d'un inspecteur passe par `chantier_inspecteurs` : une trentaine de
-- politiques et huit procédures en dépendent, toutes testées. Plutôt que de les
-- réécrire, la liaison est tenue à jour par la base :
--   nouveau chantier                         → tous les inspecteurs actifs ;
--   nouvel inspecteur, promotion, réactivation → tous les chantiers.
-- La frontière d'entreprise (062) n'est pas assouplie : les liaisons sont
-- limitées à l'entreprise et `proteger_entreprise_ligne` les revérifie.
--
-- Un compte qui a travaillé ne se supprime pas (les visites et constats portent
-- son nom) : il se désactive. Aucune donnée existante n'est modifiée ni
-- supprimée par cette migration ; elle ajoute une colonne et des liaisons.
begin;

alter table public.profiles add column if not exists desactive_le timestamptz;
comment on column public.profiles.desactive_le is
  'Compte désactivé depuis cette date ; null = actif. Écrit par le serveur uniquement.';

-- ---------------------------------------------------------------------------
-- 1. Un compte désactivé n'a plus aucun droit, sans attendre la fin du jeton.
-- ---------------------------------------------------------------------------
-- `session_mfa_valide` porte déjà la politique restrictive de toutes les tables,
-- du stockage et la garde des routes API : le refus y est donc général. Le rôle
-- et l'entreprise deviennent nuls, en seconde barrière.

create or replace function public.compte_desactive() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles where id = auth.uid() and desactive_le is not null
  );
$$;
revoke all on function public.compte_desactive() from public, anon, authenticated;
grant execute on function public.compte_desactive() to authenticated, service_role;

create or replace function public.session_mfa_valide() returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null
    and not exists (
      select 1 from public.profiles where id = auth.uid() and desactive_le is not null
    )
    and (
      coalesce(auth.jwt()->>'aal', 'aal1') = 'aal2'
      or not exists (
        select 1 from auth.mfa_factors where user_id = auth.uid() and status = 'verified'
      )
    );
$$;

create or replace function public.user_entreprise() returns uuid
language sql stable security definer set search_path = '' as $$
  select entreprise_id from public.profiles where id = auth.uid() and desactive_le is null
$$;

create or replace function public.user_role() returns text
language sql stable security definer set search_path = public, pg_catalog as $$
  select role from public.profiles where id = auth.uid() and desactive_le is null
$$;

create or replace function public.prevent_user_self_role_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.id is distinct from old.id
    or (old.entreprise_id is not null and new.entreprise_id is distinct from old.entreprise_id) then
    raise exception 'Transfert de profil interdit' using errcode = '42501';
  end if;
  if current_setting('role', true) <> 'service_role' and (
    new.role is distinct from old.role
    or new.entreprise_id is distinct from old.entreprise_id
    or new.desactive_le is distinct from old.desactive_le
  ) then
    raise exception 'Modification de rôle, d’entreprise ou d’activation réservée au serveur' using errcode = '42501';
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Rattachement automatique.
-- ---------------------------------------------------------------------------
-- Le verrou par entreprise évite qu'un chantier et un inspecteur créés au même
-- instant ne se voient pas. Chaque instruction relit l'état validé après lui.

create or replace function securionis_prive.verrouiller_equipe(p_entreprise uuid) returns void
language sql volatile security definer set search_path = '' as $$
  select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('equipe:' || p_entreprise::text, 0));
$$;
revoke all on function securionis_prive.verrouiller_equipe(uuid) from public, anon, authenticated, service_role;

create or replace function public.chantier_rattacher_equipe() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform securionis_prive.verrouiller_equipe(new.entreprise_id);
  insert into public.chantier_inspecteurs (chantier_id, inspecteur_id)
  select new.id, p.id from public.profiles p
  where p.entreprise_id = new.entreprise_id and p.role = 'inspecteur' and p.desactive_le is null
  on conflict (chantier_id, inspecteur_id) do nothing;
  return null;
end $$;
revoke all on function public.chantier_rattacher_equipe() from public, anon, authenticated;

drop trigger if exists chantier_rattacher_equipe on public.chantiers;
create trigger chantier_rattacher_equipe
  after insert on public.chantiers
  for each row execute function public.chantier_rattacher_equipe();

create or replace function public.profil_rattacher_chantiers() returns trigger
language plpgsql security definer set search_path = '' as $$
declare etait_admin boolean := false; etait_inspecteur boolean := false;
begin
  if new.entreprise_id is null then return null; end if;
  if tg_op = 'UPDATE' then
    if (new.role, new.entreprise_id, new.desactive_le)
      is not distinct from (old.role, old.entreprise_id, old.desactive_le) then return null; end if;
    etait_admin := old.role = 'administrateur' and old.desactive_le is null and old.entreprise_id is not null;
    etait_inspecteur := old.role = 'inspecteur';
  end if;
  perform securionis_prive.verrouiller_equipe(new.entreprise_id);

  -- Une entreprise sans administrateur ne pourrait plus gérer ses comptes.
  if etait_admin and (new.role <> 'administrateur' or new.desactive_le is not null)
    and not exists (
      select 1 from public.profiles p
      where p.entreprise_id = new.entreprise_id and p.role = 'administrateur' and p.desactive_le is null
    ) then
    raise exception 'DERNIER_ADMINISTRATEUR' using errcode = '23514';
  end if;

  if new.role = 'inspecteur' and new.desactive_le is null then
    insert into public.chantier_inspecteurs (chantier_id, inspecteur_id)
    select c.id, new.id from public.chantiers c where c.entreprise_id = new.entreprise_id
    on conflict (chantier_id, inspecteur_id) do nothing;
  elsif new.role = 'invité' and etait_inspecteur then
    -- Sans cela, un ancien inspecteur garderait l'écriture sur tous les
    -- chantiers. Seules les liaisons partent ; elles reviennent à la promotion.
    delete from public.chantier_inspecteurs where inspecteur_id = new.id;
  end if;
  return null;
end $$;
revoke all on function public.profil_rattacher_chantiers() from public, anon, authenticated;

drop trigger if exists profil_rattacher_chantiers on public.profiles;
create trigger profil_rattacher_chantiers
  after insert or update of role, entreprise_id, desactive_le on public.profiles
  for each row execute function public.profil_rattacher_chantiers();

-- Rattrapage : uniquement des ajouts.
insert into public.chantier_inspecteurs (chantier_id, inspecteur_id)
select c.id, p.id
from public.chantiers c
join public.profiles p on p.entreprise_id = c.entreprise_id
where p.role = 'inspecteur' and p.desactive_le is null
on conflict (chantier_id, inspecteur_id) do nothing;

-- ---------------------------------------------------------------------------
-- 3. Nom des collègues.
-- ---------------------------------------------------------------------------
-- Un inspecteur ne lisait que son propre profil : les visites d'un collègue
-- s'affichaient sans auteur et l'email du rapport partait sans signature.
-- L'invité reste limité à son propre profil.

drop policy if exists profiles_select_collegues on public.profiles;
create policy profiles_select_collegues on public.profiles
  for select to authenticated
  using (
    entreprise_id = (select public.user_entreprise())
    and (select public.user_role()) = 'inspecteur'
  );

commit;
