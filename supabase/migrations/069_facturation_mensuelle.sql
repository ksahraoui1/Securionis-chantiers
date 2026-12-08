-- 069 : facturation mensuelle.
--
-- Clients et profil de facturation, rattachement des chantiers (« dossiers »),
-- prestations hors visite, factures en brouillon puis émises, numérotation
-- continue attribuée sous verrou, journal des exécutions et bucket privé.
--
-- Principes, repris des lots précédents :
--  * frontière d'entreprise et MFA sur chaque table (politiques restrictives) ;
--  * lecture des factures réservée à l'administrateur de l'entreprise ;
--  * aucune écriture directe sur les factures : uniquement par les procédures
--    ci-dessous, qui revérifient rôle, MFA, entreprise et révision sous verrou ;
--  * une visite ou une prestation n'est rattachée qu'à UNE facture
--    (`facture_sources`, unicité) — on n'écrit rien dans `visites`, figée
--    après clôture par la migration 059 ;
--  * une facture émise est immuable (déclencheurs), corrigée seulement par
--    une note de crédit (type prévu, interface à venir) ;
--  * le numéro n'est attribué qu'à l'émission, dans la même transaction que le
--    changement de statut : ni trou, ni doublon.
begin;
set local lock_timeout = '5s';

-- ---------------------------------------------------------------------------
-- Paramètres de facturation de l'entreprise (émetteur, banque, numérotation)
-- ---------------------------------------------------------------------------
create table public.facturation_parametres (
  entreprise_id      uuid primary key references public.entreprises(id),
  emetteur_nom       text not null default '' check (char_length(emetteur_nom) <= 120),
  sous_titre         text not null default '' check (char_length(sous_titre) <= 300),
  rue                text not null default '' check (char_length(rue) <= 120),
  npa                text not null default '' check (char_length(npa) <= 16),
  localite           text not null default '' check (char_length(localite) <= 80),
  email              text not null default '' check (char_length(email) <= 254),
  telephone          text not null default '' check (char_length(telephone) <= 40),
  mobile             text not null default '' check (char_length(mobile) <= 40),
  banque             text not null default '' check (char_length(banque) <= 120),
  titulaire_compte   text not null default '' check (char_length(titulaire_compte) <= 120),
  bic                text not null default '' check (char_length(bic) <= 11),
  iban               text not null default '' check (iban ~ '^([A-Z]{2}[0-9]{2}[A-Z0-9]{1,30})?$'),
  creancier_nom      text not null default '' check (char_length(creancier_nom) <= 70),
  creancier_rue      text not null default '' check (char_length(creancier_rue) <= 70),
  creancier_npa      text not null default '' check (char_length(creancier_npa) <= 16),
  creancier_localite text not null default '' check (char_length(creancier_localite) <= 35),
  signataire         text not null default '' check (char_length(signataire) <= 120),
  prefixe_numero     text not null default 'RE-' check (prefixe_numero ~ '^[A-Z]{1,6}-?$'),
  prochain_numero    integer not null default 1 check (prochain_numero between 1 and 99999),
  assujetti_tva      boolean not null default false,
  date_facture_mode  text not null default 'dernier_jour_mois'
                     check (date_facture_mode in ('dernier_jour_mois', 'date_generation')),
  tardives_mode      text not null default 'reporter'
                     check (tardives_mode in ('reporter', 'signaler')),
  generation_auto    boolean not null default true,
  email_notification text not null default '' check (char_length(email_notification) <= 254),
  updated_at         timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Clients et profil de facturation
-- ---------------------------------------------------------------------------
create table public.clients (
  id                   uuid primary key default gen_random_uuid(),
  entreprise_id        uuid not null default public.user_entreprise() references public.entreprises(id),
  nom                  text not null check (char_length(nom) between 1 and 70),
  case_postale         text not null default '' check (char_length(case_postale) <= 70),
  rue                  text not null default '' check (char_length(rue) <= 70),
  npa                  text not null default '' check (char_length(npa) <= 16),
  localite             text not null default '' check (char_length(localite) <= 35),
  pays                 text not null default 'Suisse' check (char_length(pays) <= 40),
  email_facturation    text not null default '' check (char_length(email_facturation) <= 254),
  mode                 text not null default 'forfait_par_visite'
                       check (mode in ('forfait_par_visite', 'horaire')),
  tarif_unitaire       numeric(10,2) not null default 0 check (tarif_unitaire >= 0),
  arrondi_minutes      integer not null default 15 check (arrondi_minutes in (1, 5, 6, 10, 15, 30, 60)),
  duree_visite_minutes integer not null default 60 check (duree_visite_minutes between 1 and 1440),
  actif                boolean not null default true,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (entreprise_id, nom)
);
create index clients_entreprise_idx on public.clients(entreprise_id);

-- Un dossier hérite du profil de son client, avec surcharge possible.
alter table public.chantiers
  add column client_id uuid references public.clients(id) on delete set null,
  add column tarif_facture numeric(10,2) check (tarif_facture is null or tarif_facture >= 0),
  add column libelle_facture text check (libelle_facture is null or char_length(libelle_facture) <= 400);
create index chantiers_client_idx on public.chantiers(client_id);

-- Les champs de facturation d'un chantier n'appartiennent qu'à l'administrateur.
-- La politique d'écriture des chantiers laisse un inspecteur rattaché modifier
-- sa fiche : sans ce déclencheur, il pourrait changer de client ou de tarif.
create function public.proteger_facturation_chantier() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op = 'UPDATE'
     and new.client_id is not distinct from old.client_id
     and new.tarif_facture is not distinct from old.tarif_facture
     and new.libelle_facture is not distinct from old.libelle_facture then
    return new;
  end if;
  if tg_op = 'INSERT' and new.client_id is null and new.tarif_facture is null and new.libelle_facture is null then
    return new;
  end if;
  if current_user not in ('service_role', 'postgres', 'supabase_admin')
     and coalesce(public.user_role(), '') <> 'administrateur' then
    raise exception 'Facturation du chantier réservée à l''administrateur' using errcode = '42501';
  end if;
  if new.client_id is not null and not exists (
    select 1 from public.clients c where c.id = new.client_id and c.entreprise_id = new.entreprise_id
  ) then
    raise exception 'Client hors entreprise' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function public.proteger_facturation_chantier() from public, anon, authenticated, service_role;
create trigger proteger_facturation_chantier before insert or update on public.chantiers
  for each row execute function public.proteger_facturation_chantier();

-- ---------------------------------------------------------------------------
-- Prestations hors visite (contrôle de dossier, séance…)
-- ---------------------------------------------------------------------------
create table public.prestations (
  id              uuid primary key default gen_random_uuid(),
  entreprise_id   uuid not null default public.user_entreprise() references public.entreprises(id),
  client_id       uuid not null references public.clients(id),
  chantier_id     uuid references public.chantiers(id),
  date_prestation date not null,
  description     text not null check (char_length(description) between 1 and 600),
  duree_minutes   integer check (duree_minutes is null or duree_minutes between 1 and 6000),
  quantite        numeric(10,2) check (quantite is null or quantite > 0),
  created_by      uuid default auth.uid(),
  created_at      timestamptz not null default now()
);
create index prestations_client_idx on public.prestations(client_id, date_prestation);

-- ---------------------------------------------------------------------------
-- Factures, lignes, rattachement des prestations
-- ---------------------------------------------------------------------------
create table public.factures (
  id                 uuid primary key default gen_random_uuid(),
  entreprise_id      uuid not null references public.entreprises(id),
  client_id          uuid not null references public.clients(id),
  type               text not null default 'facture' check (type in ('facture', 'note_credit')),
  facture_origine_id uuid references public.factures(id),
  periode            date not null check (extract(day from periode) = 1),
  statut             text not null default 'brouillon' check (statut in ('brouillon', 'emise', 'payee', 'annulee')),
  numero             text,
  date_facture       date not null,
  montant_total      numeric(12,2) not null default 0,
  revision           integer not null default 1 check (revision > 0),
  alertes            jsonb not null default '[]'::jsonb check (jsonb_typeof(alertes) = 'array'),
  origine            text not null default 'manuel' check (origine in ('automatique', 'manuel')),
  snapshot           jsonb,
  pdf_path           text,
  pdf_sha256         text check (pdf_sha256 is null or pdf_sha256 ~ '^[0-9a-f]{64}$'),
  emise_le           timestamptz,
  emise_par          uuid,
  payee_le           date,
  annulee_le         timestamptz,
  motif_annulation   text check (motif_annulation is null or char_length(motif_annulation) between 3 and 500),
  email_envoye_le    timestamptz,
  email_destinataire text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  check ((type = 'note_credit') = (facture_origine_id is not null)),
  check ((statut = 'brouillon') = (numero is null)),
  check (statut = 'brouillon' or (snapshot is not null and emise_le is not null))
);
create unique index factures_numero_unique on public.factures(entreprise_id, numero) where numero is not null;
-- Idempotence : une seule facture vivante par client et par mois.
create unique index factures_client_periode_unique on public.factures(entreprise_id, client_id, periode)
  where type = 'facture' and statut <> 'annulee';
create index factures_liste_idx on public.factures(entreprise_id, periode desc, statut);

create table public.facture_lignes (
  id            uuid primary key default gen_random_uuid(),
  facture_id    uuid not null references public.factures(id) on delete cascade,
  position      integer not null check (position between 1 and 500),
  chantier_id   uuid references public.chantiers(id) on delete set null,
  ligne_dates   text not null default '' check (char_length(ligne_dates) <= 300),
  description   text not null check (char_length(description) between 1 and 1000),
  quantite      numeric(10,2) not null check (quantite >= 0),
  unite         text not null check (char_length(unite) between 1 and 20),
  prix_unitaire numeric(10,2) not null check (prix_unitaire >= 0),
  montant       numeric(12,2) not null,
  manuelle      boolean not null default false,
  unique (facture_id, position)
);
create index facture_lignes_facture_idx on public.facture_lignes(facture_id);

create table public.facture_sources (
  id            uuid primary key default gen_random_uuid(),
  facture_id    uuid not null references public.factures(id) on delete cascade,
  ligne_id      uuid references public.facture_lignes(id) on delete cascade,
  visite_id     uuid unique references public.visites(id),
  prestation_id uuid unique references public.prestations(id),
  date_source   date not null,
  duree_minutes integer check (duree_minutes is null or duree_minutes between 0 and 6000),
  exclue        boolean not null default false,
  tardive       boolean not null default false,
  check (num_nonnulls(visite_id, prestation_id) = 1),
  check (exclue or ligne_id is not null)
);
create index facture_sources_facture_idx on public.facture_sources(facture_id);

-- ---------------------------------------------------------------------------
-- Journal des exécutions (tâche planifiée et génération manuelle)
-- ---------------------------------------------------------------------------
create table public.facturation_executions (
  id            uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.entreprises(id),
  periode       date not null check (extract(day from periode) = 1),
  declencheur   text not null check (declencheur in ('automatique', 'manuel')),
  lance_par     uuid,
  demarre_le    timestamptz not null default now(),
  termine_le    timestamptz,
  statut        text not null default 'en_cours' check (statut in ('en_cours', 'succes', 'partiel', 'echec')),
  nb_factures   integer not null default 0,
  details       jsonb not null default '{}'::jsonb,
  erreurs       jsonb not null default '[]'::jsonb
);
create index facturation_executions_idx on public.facturation_executions(entreprise_id, demarre_le desc);

-- ---------------------------------------------------------------------------
-- Immutabilité
-- ---------------------------------------------------------------------------
create function public.proteger_facture() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.statut <> 'brouillon' then
      raise exception 'Une facture émise ne se supprime pas' using errcode = '42501';
    end if;
    return old;
  end if;
  if old.statut = 'brouillon' then
    return new;
  end if;
  -- Après émission : seuls le suivi (paiement, annulation, envoi) et le PDF
  -- figé, posé une seule fois, peuvent changer.
  if new.id <> old.id or new.entreprise_id <> old.entreprise_id or new.client_id <> old.client_id
     or new.type <> old.type or new.facture_origine_id is distinct from old.facture_origine_id
     or new.periode <> old.periode or new.numero is distinct from old.numero
     or new.date_facture <> old.date_facture or new.montant_total <> old.montant_total
     or new.revision <> old.revision or new.alertes <> old.alertes
     or new.snapshot is distinct from old.snapshot or new.emise_le is distinct from old.emise_le
     or new.emise_par is distinct from old.emise_par or new.origine <> old.origine
     or new.created_at <> old.created_at then
    raise exception 'Facture émise immuable : corriger par une note de crédit' using errcode = '42501';
  end if;
  if old.pdf_path is not null and (new.pdf_path is distinct from old.pdf_path or new.pdf_sha256 is distinct from old.pdf_sha256) then
    raise exception 'Le PDF émis est figé' using errcode = '42501';
  end if;
  if new.statut <> old.statut and not (
       (old.statut = 'emise' and new.statut in ('payee', 'annulee'))
    or (old.statut = 'payee' and new.statut = 'emise')
  ) then
    raise exception 'Transition de statut refusée' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function public.proteger_facture() from public, anon, authenticated, service_role;
create trigger proteger_facture before update or delete on public.factures
  for each row execute function public.proteger_facture();

create function public.proteger_contenu_facture() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare v_facture uuid := coalesce(new.facture_id, old.facture_id);
begin
  -- La suppression en cascade d'un brouillon passe ici aussi.
  if exists (select 1 from public.factures f where f.id = v_facture and f.statut <> 'brouillon') then
    raise exception 'Contenu d''une facture émise immuable' using errcode = '42501';
  end if;
  return coalesce(new, old);
end $$;
revoke all on function public.proteger_contenu_facture() from public, anon, authenticated, service_role;
create trigger proteger_lignes before insert or update or delete on public.facture_lignes
  for each row execute function public.proteger_contenu_facture();
create trigger proteger_sources before insert or update or delete on public.facture_sources
  for each row execute function public.proteger_contenu_facture();

-- Une prestation facturée (hors brouillon) ne se modifie plus.
create function public.proteger_prestation() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if exists (
    select 1 from public.facture_sources s join public.factures f on f.id = s.facture_id
    where s.prestation_id = old.id and f.statut <> 'brouillon'
  ) then
    raise exception 'Prestation déjà facturée' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  if new.client_id is distinct from old.client_id and exists (select 1 from public.facture_sources s where s.prestation_id = old.id) then
    raise exception 'Prestation rattachée à un brouillon : supprimer d''abord le brouillon' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function public.proteger_prestation() from public, anon, authenticated, service_role;
create trigger proteger_prestation before update or delete on public.prestations
  for each row execute function public.proteger_prestation();

create function public.verifier_prestation_entreprise() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if not exists (select 1 from public.clients c where c.id = new.client_id and c.entreprise_id = new.entreprise_id) then
    raise exception 'Client hors entreprise' using errcode = '42501';
  end if;
  if new.chantier_id is not null and not exists (
    select 1 from public.chantiers ch where ch.id = new.chantier_id and ch.entreprise_id = new.entreprise_id
  ) then
    raise exception 'Chantier hors entreprise' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function public.verifier_prestation_entreprise() from public, anon, authenticated, service_role;
create trigger verifier_prestation_entreprise before insert or update on public.prestations
  for each row execute function public.verifier_prestation_entreprise();

-- Le prochain numéro ne peut pas revenir sur un numéro déjà émis.
create function public.proteger_numerotation() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare v_max integer;
begin
  select max(substring(f.numero from '([0-9]+)$')::integer) into v_max
    from public.factures f
   where f.entreprise_id = new.entreprise_id and f.numero like new.prefixe_numero || '%';
  if v_max is not null and new.prochain_numero <= v_max then
    raise exception 'Le prochain numéro doit dépasser %', v_max using errcode = '23514';
  end if;
  new.updated_at := now();
  return new;
end $$;
revoke all on function public.proteger_numerotation() from public, anon, authenticated, service_role;
create trigger proteger_numerotation before insert or update on public.facturation_parametres
  for each row execute function public.proteger_numerotation();

-- ---------------------------------------------------------------------------
-- RLS : administrateur de l'entreprise, session MFA
-- ---------------------------------------------------------------------------
revoke all on public.facturation_parametres, public.clients, public.prestations, public.factures,
  public.facture_lignes, public.facture_sources, public.facturation_executions
  from public, anon, authenticated, service_role;
grant select, insert, update on public.facturation_parametres to authenticated;
grant select, insert, update, delete on public.clients, public.prestations to authenticated;
grant select on public.factures, public.facture_lignes, public.facture_sources, public.facturation_executions to authenticated;
grant select, insert, update, delete on public.facturation_parametres, public.clients, public.prestations,
  public.factures, public.facture_lignes, public.facture_sources, public.facturation_executions to service_role;

do $$
declare t text;
begin
  foreach t in array array['facturation_parametres', 'clients', 'prestations', 'factures', 'facturation_executions'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy session_mfa_requise on public.%I as restrictive for all to authenticated using ((select public.session_mfa_valide())) with check ((select public.session_mfa_valide()))', t);
    execute format('create policy entreprise_requise on public.%I as restrictive for all to authenticated using (entreprise_id = (select public.user_entreprise())) with check (entreprise_id = (select public.user_entreprise()))', t);
    execute format('create policy administrateur on public.%I for all to authenticated using ((select public.user_role()) = %L) with check ((select public.user_role()) = %L)', t, 'administrateur', 'administrateur');
  end loop;
  foreach t in array array['facture_lignes', 'facture_sources'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy session_mfa_requise on public.%I as restrictive for all to authenticated using ((select public.session_mfa_valide())) with check ((select public.session_mfa_valide()))', t);
    execute format('create policy administrateur on public.%I for select to authenticated using ((select public.user_role()) = %L and exists (select 1 from public.factures f where f.id = facture_id and f.entreprise_id = (select public.user_entreprise())))', t, 'administrateur');
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Procédures
-- ---------------------------------------------------------------------------
create schema if not exists securionis_prive;
revoke all on schema securionis_prive from public, anon, authenticated;

-- Administrateur authentifié, MFA, rattaché à une entreprise.
create function securionis_prive.facturation_admin() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v_entreprise uuid;
begin
  if auth.uid() is null or not coalesce(public.session_mfa_valide(), false) then
    raise exception 'Session MFA requise' using errcode = '42501';
  end if;
  if coalesce(public.user_role(), '') <> 'administrateur' then
    raise exception 'Réservé à l''administrateur' using errcode = '42501';
  end if;
  v_entreprise := public.user_entreprise();
  if v_entreprise is null then
    raise exception 'Entreprise requise' using errcode = '42501';
  end if;
  return v_entreprise;
end $$;

-- Écrit lignes et sources d'un brouillon. Les montants sont recalculés ici :
-- le serveur ne reprend du client que quantités, prix et textes.
create function securionis_prive.ecrire_contenu_brouillon(p_facture uuid, p_lignes jsonb, p_sources jsonb)
returns numeric language plpgsql security definer set search_path = '' as $$
declare
  v_ligne jsonb;
  v_ids uuid[] := '{}';
  v_id uuid;
  v_index integer := 0;
  v_total numeric(12,2) := 0;
  v_montant numeric(12,2);
  v_source jsonb;
  v_cible integer;
begin
  if jsonb_typeof(p_lignes) <> 'array' or jsonb_array_length(p_lignes) = 0 or jsonb_array_length(p_lignes) > 500 then
    raise exception 'Lignes invalides' using errcode = '22023';
  end if;
  if jsonb_typeof(p_sources) <> 'array' then
    raise exception 'Sources invalides' using errcode = '22023';
  end if;
  for v_ligne in select * from jsonb_array_elements(p_lignes) loop
    v_index := v_index + 1;
    v_montant := round((v_ligne->>'quantite')::numeric * (v_ligne->>'prix_unitaire')::numeric, 2);
    insert into public.facture_lignes(facture_id, position, chantier_id, ligne_dates, description, quantite, unite, prix_unitaire, montant, manuelle)
    values (p_facture, v_index, nullif(v_ligne->>'chantier_id', '')::uuid, coalesce(v_ligne->>'ligne_dates', ''),
            v_ligne->>'description', (v_ligne->>'quantite')::numeric, v_ligne->>'unite',
            (v_ligne->>'prix_unitaire')::numeric, v_montant, coalesce((v_ligne->>'manuelle')::boolean, false))
    returning id into v_id;
    v_ids := v_ids || v_id;
    v_total := v_total + v_montant;
  end loop;
  for v_source in select * from jsonb_array_elements(p_sources) loop
    v_cible := nullif(v_source->>'ligne', '')::integer;
    if v_cible is not null and (v_cible < 1 or v_cible > v_index) then
      raise exception 'Ligne de rattachement inconnue' using errcode = '22023';
    end if;
    insert into public.facture_sources(facture_id, ligne_id, visite_id, prestation_id, date_source, duree_minutes, exclue, tardive)
    values (p_facture, case when v_cible is null then null else v_ids[v_cible] end,
            nullif(v_source->>'visite_id', '')::uuid, nullif(v_source->>'prestation_id', '')::uuid,
            (v_source->>'date_source')::date, nullif(v_source->>'duree_minutes', '')::integer,
            coalesce((v_source->>'exclue')::boolean, false), coalesce((v_source->>'tardive')::boolean, false));
  end loop;
  return v_total;
end $$;

create function securionis_prive.enregistrer_brouillon(
  p_entreprise uuid, p_client uuid, p_periode date, p_date_facture date,
  p_lignes jsonb, p_sources jsonb, p_alertes jsonb, p_origine text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_facture uuid;
  v_fin date := (p_periode + interval '1 month' - interval '1 day')::date;
  v_total numeric(12,2);
  v_source jsonb;
begin
  if p_periode is null or extract(day from p_periode) <> 1 then
    raise exception 'Période invalide' using errcode = '22023';
  end if;
  -- Verrou sur le client : deux générations concurrentes se sérialisent ici.
  perform 1 from public.clients c
   where c.id = p_client and c.entreprise_id = p_entreprise and c.actif for update;
  if not found then
    raise exception 'Client inconnu ou inactif' using errcode = '42501';
  end if;
  select f.id into v_facture from public.factures f
   where f.entreprise_id = p_entreprise and f.client_id = p_client and f.periode = p_periode
     and f.type = 'facture' and f.statut <> 'annulee';
  if found then
    return jsonb_build_object('facture_id', v_facture, 'cree', false);
  end if;
  -- Chaque source doit appartenir à ce client, à cette entreprise et à la
  -- période (ou la précéder : prestation tardive).
  for v_source in select * from jsonb_array_elements(p_sources) loop
    if v_source ? 'visite_id' and nullif(v_source->>'visite_id', '') is not null then
      if not exists (
        select 1 from public.visites v join public.chantiers ch on ch.id = v.chantier_id
         where v.id = (v_source->>'visite_id')::uuid and ch.client_id = p_client
           and ch.entreprise_id = p_entreprise and v.statut = 'terminee'
           and v.date_visite <= v_fin and v.date_visite = (v_source->>'date_source')::date
      ) then
        raise exception 'Visite non facturable pour ce client' using errcode = '42501';
      end if;
    else
      if not exists (
        select 1 from public.prestations p
         where p.id = (v_source->>'prestation_id')::uuid and p.client_id = p_client
           and p.entreprise_id = p_entreprise and p.date_prestation <= v_fin
           and p.date_prestation = (v_source->>'date_source')::date
      ) then
        raise exception 'Prestation non facturable pour ce client' using errcode = '42501';
      end if;
    end if;
  end loop;
  insert into public.factures(entreprise_id, client_id, periode, date_facture, alertes, origine)
  values (p_entreprise, p_client, p_periode, p_date_facture, coalesce(p_alertes, '[]'::jsonb), p_origine)
  returning id into v_facture;
  v_total := securionis_prive.ecrire_contenu_brouillon(v_facture, p_lignes, p_sources);
  if v_total <= 0 then
    raise exception 'Aucune facture à 0.00' using errcode = '22023';
  end if;
  update public.factures set montant_total = v_total where id = v_facture;
  return jsonb_build_object('facture_id', v_facture, 'cree', true);
end $$;

-- Génération par un administrateur (bouton « Générer maintenant »).
create function public.enregistrer_brouillon_facture(
  p_client uuid, p_periode date, p_date_facture date, p_lignes jsonb, p_sources jsonb, p_alertes jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  return securionis_prive.enregistrer_brouillon(securionis_prive.facturation_admin(), p_client, p_periode,
    p_date_facture, p_lignes, p_sources, p_alertes, 'manuel');
end $$;

-- Génération par la tâche planifiée : clé de service uniquement.
create function public.enregistrer_brouillon_facture_service(
  p_entreprise uuid, p_client uuid, p_periode date, p_date_facture date, p_lignes jsonb, p_sources jsonb, p_alertes jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if p_entreprise is null then raise exception 'Entreprise requise' using errcode = '22023'; end if;
  return securionis_prive.enregistrer_brouillon(p_entreprise, p_client, p_periode,
    p_date_facture, p_lignes, p_sources, p_alertes, 'automatique');
end $$;

-- Revue d'un brouillon : remplace lignes et rattachements, sous révision.
-- L'ensemble des sources ne peut pas changer (ni ajout ni retrait) : seule leur
-- répartition, leur exclusion ou leur durée.
create function public.remplacer_brouillon_facture(
  p_facture uuid, p_revision integer, p_date_facture date, p_lignes jsonb, p_sources jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_entreprise uuid := securionis_prive.facturation_admin();
  v_facture public.factures;
  v_total numeric(12,2);
  v_existantes text[];
  v_recues text[];
begin
  select * into v_facture from public.factures where id = p_facture and entreprise_id = v_entreprise for update;
  if not found then raise exception 'Facture inconnue' using errcode = '42501'; end if;
  if v_facture.statut <> 'brouillon' then raise exception 'Seul un brouillon se modifie' using errcode = '42501'; end if;
  if v_facture.revision <> p_revision then raise exception 'Le brouillon a changé entre-temps' using errcode = '40001'; end if;
  select coalesce(array_agg(coalesce(visite_id, prestation_id)::text order by coalesce(visite_id, prestation_id)::text), '{}')
    into v_existantes from public.facture_sources where facture_id = p_facture;
  select coalesce(array_agg(coalesce(nullif(s->>'visite_id', ''), s->>'prestation_id') order by coalesce(nullif(s->>'visite_id', ''), s->>'prestation_id')), '{}')
    into v_recues from jsonb_array_elements(p_sources) s;
  if v_existantes <> v_recues then
    raise exception 'Les prestations du brouillon ne correspondent pas' using errcode = '22023';
  end if;
  -- Les dates et l'appartenance sont reprises de la base, pas du client.
  p_sources := (
    select coalesce(jsonb_agg(s || jsonb_build_object('date_source', fs.date_source, 'tardive', fs.tardive)), '[]'::jsonb)
      from jsonb_array_elements(p_sources) s
      join public.facture_sources fs on fs.facture_id = p_facture
       and coalesce(fs.visite_id, fs.prestation_id)::text = coalesce(nullif(s->>'visite_id', ''), s->>'prestation_id')
  );
  delete from public.facture_sources where facture_id = p_facture;
  delete from public.facture_lignes where facture_id = p_facture;
  v_total := securionis_prive.ecrire_contenu_brouillon(p_facture, p_lignes, p_sources);
  if v_total <= 0 then raise exception 'Aucune facture à 0.00' using errcode = '22023'; end if;
  update public.factures
     set montant_total = v_total, revision = revision + 1, updated_at = now(),
         date_facture = coalesce(p_date_facture, date_facture)
   where id = p_facture;
  return jsonb_build_object('revision', v_facture.revision + 1, 'montant_total', v_total);
end $$;

create function public.supprimer_brouillon_facture(p_facture uuid, p_revision integer)
returns void language plpgsql security definer set search_path = '' as $$
declare v_entreprise uuid := securionis_prive.facturation_admin(); v_facture public.factures;
begin
  select * into v_facture from public.factures where id = p_facture and entreprise_id = v_entreprise for update;
  if not found then raise exception 'Facture inconnue' using errcode = '42501'; end if;
  if v_facture.statut <> 'brouillon' then raise exception 'Seul un brouillon se supprime' using errcode = '42501'; end if;
  if v_facture.revision <> p_revision then raise exception 'Le brouillon a changé entre-temps' using errcode = '40001'; end if;
  delete from public.factures where id = p_facture;
  insert into public.audit_logs(user_id, entreprise_id, action, resource, resource_id, details)
  values (auth.uid(), v_entreprise, 'supprimer_brouillon_facture', 'factures', p_facture,
          jsonb_build_object('client_id', v_facture.client_id, 'periode', v_facture.periode));
end $$;

-- Émission : numéro définitif sous verrou, données figées, journal, dans une
-- seule transaction. Le PDF est produit ensuite depuis le snapshot.
create function public.emettre_facture(p_facture uuid, p_revision integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_entreprise uuid := securionis_prive.facturation_admin();
  v_facture public.factures;
  v_param public.facturation_parametres;
  v_client public.clients;
  v_numero text;
  v_snapshot jsonb;
begin
  select * into v_facture from public.factures where id = p_facture and entreprise_id = v_entreprise for update;
  if not found then raise exception 'Facture inconnue' using errcode = '42501'; end if;
  if v_facture.statut <> 'brouillon' then
    -- Rejeu après une réponse perdue : même facture, déjà émise.
    return jsonb_build_object('numero', v_facture.numero, 'deja_emise', true);
  end if;
  if v_facture.revision <> p_revision then raise exception 'Le brouillon a changé entre-temps' using errcode = '40001'; end if;
  if v_facture.montant_total <= 0 then raise exception 'Aucune facture à 0.00' using errcode = '22023'; end if;
  select * into v_param from public.facturation_parametres where entreprise_id = v_entreprise for update;
  if not found or v_param.iban = '' or v_param.creancier_nom = '' or v_param.emetteur_nom = '' then
    raise exception 'Paramètres de facturation incomplets (émetteur, créancier, IBAN)' using errcode = '22023';
  end if;
  select * into v_client from public.clients where id = v_facture.client_id;
  v_numero := v_param.prefixe_numero || lpad(v_param.prochain_numero::text, 5, '0');
  update public.facturation_parametres set prochain_numero = prochain_numero + 1 where entreprise_id = v_entreprise;
  v_snapshot := jsonb_build_object(
    'version', 1,
    'numero', v_numero,
    'date_facture', v_facture.date_facture,
    'periode', v_facture.periode,
    'montant_total', v_facture.montant_total,
    'emetteur', to_jsonb(v_param) - 'prochain_numero' - 'updated_at' - 'entreprise_id',
    'client', to_jsonb(v_client) - 'entreprise_id' - 'created_at' - 'updated_at',
    'lignes', (select coalesce(jsonb_agg(to_jsonb(l) - 'facture_id' order by l.position), '[]'::jsonb)
                 from public.facture_lignes l where l.facture_id = p_facture),
    'sources', (select coalesce(jsonb_agg(jsonb_build_object('visite_id', s.visite_id, 'prestation_id', s.prestation_id,
                  'date_source', s.date_source, 'exclue', s.exclue, 'tardive', s.tardive, 'duree_minutes', s.duree_minutes,
                  'ligne_id', s.ligne_id) order by s.date_source), '[]'::jsonb)
                 from public.facture_sources s where s.facture_id = p_facture)
  );
  update public.factures
     set statut = 'emise', numero = v_numero, snapshot = v_snapshot,
         emise_le = now(), emise_par = auth.uid(), updated_at = now()
   where id = p_facture;
  insert into public.audit_logs(user_id, entreprise_id, action, resource, resource_id, details)
  values (auth.uid(), v_entreprise, 'emettre_facture', 'factures', p_facture,
          jsonb_build_object('numero', v_numero, 'montant_total', v_facture.montant_total, 'periode', v_facture.periode));
  return jsonb_build_object('numero', v_numero, 'deja_emise', false);
end $$;

create function public.attacher_pdf_facture(p_facture uuid, p_path text, p_sha256 text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_entreprise uuid := securionis_prive.facturation_admin(); v_facture public.factures;
begin
  select * into v_facture from public.factures where id = p_facture and entreprise_id = v_entreprise for update;
  if not found then raise exception 'Facture inconnue' using errcode = '42501'; end if;
  if v_facture.statut = 'brouillon' then raise exception 'Facture non émise' using errcode = '42501'; end if;
  if v_facture.pdf_path is not null then
    if v_facture.pdf_path = p_path and v_facture.pdf_sha256 = p_sha256 then return; end if;
    raise exception 'Le PDF émis est figé' using errcode = '42501';
  end if;
  if p_path is null or p_path not like v_entreprise::text || '/%' or p_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'Référence de PDF invalide' using errcode = '22023';
  end if;
  if not exists (select 1 from storage.objects where bucket_id = 'factures' and name = p_path) then
    raise exception 'Fichier absent' using errcode = '22023';
  end if;
  update public.factures set pdf_path = p_path, pdf_sha256 = p_sha256, updated_at = now() where id = p_facture;
end $$;

create function public.marquer_facture_envoyee(p_facture uuid, p_destinataire text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_entreprise uuid := securionis_prive.facturation_admin();
begin
  update public.factures set email_envoye_le = now(), email_destinataire = left(p_destinataire, 254), updated_at = now()
   where id = p_facture and entreprise_id = v_entreprise and statut in ('emise', 'payee');
  if not found then raise exception 'Facture non émise' using errcode = '42501'; end if;
  insert into public.audit_logs(user_id, entreprise_id, action, resource, resource_id, details)
  values (auth.uid(), v_entreprise, 'envoyer_facture', 'factures', p_facture, jsonb_build_object('sent_to', p_destinataire));
end $$;

create function public.marquer_facture_payee(p_facture uuid, p_date date)
returns void language plpgsql security definer set search_path = '' as $$
declare v_entreprise uuid := securionis_prive.facturation_admin();
begin
  if p_date is null then
    update public.factures set statut = 'emise', payee_le = null, updated_at = now()
     where id = p_facture and entreprise_id = v_entreprise and statut = 'payee';
  else
    update public.factures set statut = 'payee', payee_le = p_date, updated_at = now()
     where id = p_facture and entreprise_id = v_entreprise and statut in ('emise', 'payee');
  end if;
  if not found then raise exception 'Statut incompatible' using errcode = '42501'; end if;
  insert into public.audit_logs(user_id, entreprise_id, action, resource, resource_id, details)
  values (auth.uid(), v_entreprise, 'marquer_facture_payee', 'factures', p_facture, jsonb_build_object('payee_le', p_date));
end $$;

-- Annulation d'une facture émise. Le modèle de note de crédit est prêt
-- (type `note_credit`, `facture_origine_id`) ; son interface viendra ensuite.
create function public.annuler_facture(p_facture uuid, p_motif text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_entreprise uuid := securionis_prive.facturation_admin();
begin
  if p_motif is null or char_length(trim(p_motif)) < 3 then
    raise exception 'Motif requis' using errcode = '22023';
  end if;
  update public.factures set statut = 'annulee', annulee_le = now(), motif_annulation = trim(p_motif), updated_at = now()
   where id = p_facture and entreprise_id = v_entreprise and statut = 'emise';
  if not found then raise exception 'Seule une facture émise non payée s''annule' using errcode = '42501'; end if;
  insert into public.audit_logs(user_id, entreprise_id, action, resource, resource_id, details)
  values (auth.uid(), v_entreprise, 'annuler_facture', 'factures', p_facture, jsonb_build_object('motif', trim(p_motif)));
end $$;

revoke all on function securionis_prive.facturation_admin(), securionis_prive.ecrire_contenu_brouillon(uuid, jsonb, jsonb),
  securionis_prive.enregistrer_brouillon(uuid, uuid, date, date, jsonb, jsonb, jsonb, text)
  from public, anon, authenticated, service_role;
revoke all on function public.enregistrer_brouillon_facture(uuid, date, date, jsonb, jsonb, jsonb),
  public.enregistrer_brouillon_facture_service(uuid, uuid, date, date, jsonb, jsonb, jsonb),
  public.remplacer_brouillon_facture(uuid, integer, date, jsonb, jsonb),
  public.supprimer_brouillon_facture(uuid, integer),
  public.emettre_facture(uuid, integer),
  public.attacher_pdf_facture(uuid, text, text),
  public.marquer_facture_envoyee(uuid, text),
  public.marquer_facture_payee(uuid, date),
  public.annuler_facture(uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.enregistrer_brouillon_facture(uuid, date, date, jsonb, jsonb, jsonb),
  public.remplacer_brouillon_facture(uuid, integer, date, jsonb, jsonb),
  public.supprimer_brouillon_facture(uuid, integer),
  public.emettre_facture(uuid, integer),
  public.attacher_pdf_facture(uuid, text, text),
  public.marquer_facture_envoyee(uuid, text),
  public.marquer_facture_payee(uuid, date),
  public.annuler_facture(uuid, text)
  to authenticated;
grant execute on function public.enregistrer_brouillon_facture_service(uuid, uuid, date, date, jsonb, jsonb, jsonb) to service_role;

-- ---------------------------------------------------------------------------
-- Stockage : bucket privé, accessible uniquement par l'API (clé de service,
-- après contrôle d'accès et vérification de l'empreinte). Conservation 10 ans.
-- ---------------------------------------------------------------------------
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('factures', 'factures', false, 10485760, array['application/pdf'])
on conflict (id) do nothing;
create policy factures_api_seulement on storage.objects as restrictive for all to anon, authenticated
  using (bucket_id <> 'factures') with check (bucket_id <> 'factures');

commit;
