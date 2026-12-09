# Facturation mensuelle

Chaque 1er du mois à 06:00 (heure de Zurich), l'application prépare pour chaque
client actif une facture **en brouillon** avec les prestations du mois
précédent. Un administrateur la revoit, puis la valide. Au moment de la
validation, la facture reçoit son numéro définitif (`RE-00061`, `RE-00062`…), son
PDF avec QR-facture suisse est archivé, et elle peut être envoyée par e-mail.

Rien ne part chez un client sans validation explicite.

## En bref

| Écran | Rôle |
|---|---|
| `/admin/facturation` | liste filtrable (mois, client, statut), « Générer maintenant », journal des exécutions |
| `/admin/facturation/<id>` | revue : aperçu PDF, retouche des positions, exclusion d'une visite, position manuelle, validation, envoi, paiement, annulation |
| `/admin/facturation/clients` | clients (adresse, mode, tarif), rattachement des dossiers, tarif et libellé par dossier, prestations hors visite |
| `/admin/facturation/parametres` | émetteur, banque, créancier QR, numérotation, règles, génération automatique |

Réservé à l'administrateur, avec une session à second facteur (MFA), et cloisonné
par entreprise.

## Mise en route

1. **Paramètres** : renseigner l'émetteur, la banque, l'IBAN (IBAN suisse
   classique, pas un QR-IBAN), le créancier de la QR-facture, et le **prochain
   numéro** (par exemple 61 si la dernière facture papier était RE-00060).
   Aucune de ces données n'est écrite dans le code. Régler aussi **« Facturer
   les prestations à partir du »** sur le premier jour non encore facturé sur
   papier : sans cette date, la première génération reprendrait tout
   l'historique comme prestations tardives.
2. **Clients** : créer chaque client facturé (nom, case postale, adresse, mode
   *forfait par visite* ou *horaire*, tarif), puis rattacher ses dossiers. Un
   dossier peut avoir son propre tarif et son propre libellé.
3. **Générer** un mois pour essayer : bouton « Générer maintenant ». Un
   brouillon se supprime tant qu'il n'est pas validé, et ses visites
   redeviennent alors facturables.

## Ce qu'on facture

- **Une position par dossier.** Une ligne de dates groupées
  (`03, 16, 24 et 30.11.2026`), puis le libellé `CAMAC 243'613 - <projet>`.
- **Forfait par visite** : la quantité est le nombre de visites terminées
  (`4.00 forfait`).
- **Horaire** : la quantité est la somme des durées, arrondie au pas supérieur
  du client (15 minutes par défaut, donc `0.75 h`). Une visite sans durée vaut
  la durée par défaut du client.
- **Prestations hors visite** (séance, rapport…) : une position chacune, saisie
  dans l'écran des clients.
- Seules les visites **terminées** comptent, et une visite ne figure jamais sur
  deux factures (unicité en base).
- **Avant la date de début** (paramètre) : jamais facturé, c'est l'historique
  facturé hors de l'application.
- **Prestation tardive** (d'un mois déjà facturé) : reportée sur la facture
  suivante, et signalée dans le brouillon si le paramètre le demande.
- Un dossier qui a des visites mais **aucun client** n'est pas facturé : il est
  signalé dans le résultat de la génération et dans le récapitulatif.

Formats : montants `1'900.00` sur la facture et `1 900.00` sur la QR-facture,
dates `JJ.MM.AAAA`. « Page X de Y » n'apparaît que si la facture a plusieurs
pages.

## Garanties

- **Idempotence** : une seule facture par client et par mois. Relancer la
  génération ne crée rien de plus.
- **Numérotation continue et sans trou** : le numéro n'est attribué qu'à la
  validation, dans la même transaction que l'incrément du compteur. Une
  validation rejouée après une coupure rend le même numéro.
- **Facture émise immuable** : ni son contenu, ni son montant, ni son PDF ne
  changent, même si l'émetteur ou le client sont modifiés ensuite (instantané
  JSON figé à l'émission). Une erreur se corrige par annulation (avec motif,
  numéro conservé). Le modèle de note de crédit existe en base, son écran
  viendra ensuite.
- **Archivage** : PDF dans le bucket privé `factures` (accessible uniquement par
  l'API), avec son empreinte SHA-256 vérifiée à chaque relecture. Conservation
  légale : 10 ans. Aucune suppression n'est prévue.
- **Journal** : émission, envoi, paiement et annulation sont inscrits dans
  `audit_logs`, dans la même transaction. Les exécutions de génération sont
  dans `facturation_executions`.

## Duplicatas

Deux usages, aucun ne crée de facture ni ne consomme de numéro.

- **Facture émise par l'application** : bouton « Duplicata (PDF) » sur la
  facture. Copie rendue depuis l'instantané figé, titre « — duplicata »,
  filigrane et mention « DUPLICATA — établi le … ». La page QR y est jointe,
  même pour une facture payée, qui porte alors aussi la date de paiement. Le PDF archivé n'est pas touché. Refusé pour un brouillon ou une
  facture annulée.
- **Mois facturé sur papier** (antérieur à la date de début) : section
  « Duplicata d'un mois facturé sur papier » de l'écran Facturation. Choisir le
  client, le mois, saisir le numéro de la facture papier (et sa date, sinon le
  dernier jour du mois). La facture est reconstituée depuis les visites
  terminées et prestations **du seul mois**, aux tarifs actuels du client et des
  dossiers, avec la page QR au nom du numéro papier et la mention « Reconstitué depuis les prestations
  enregistrées ». Refusé pour un mois facturé par l'application.

Les deux sont journalisés (`duplicata_facture`, `duplicata_facture_papier`).

> Le duplicata papier reprend les **tarifs actuels** : si un tarif a changé
> depuis, le montant peut différer de l'original. Comparer au papier avant de
> le transmettre.

## Génération automatique (serveur)

Une minuterie systemd appelle la route `POST /api/facturation/tache-mensuelle`
**directement sur le conteneur** (`127.0.0.1:3000`). La route exige un secret
partagé et refuse toute requête passée par nginx ou Cloudflare.

```bash
# Une fois, sur le serveur : secret dans le .env de l'application, puis
# redémarrage du conteneur pour qu'il le lise.
echo "FACTURATION_CRON_SECRET=$(openssl rand -hex 32)" >> /app/securionis/.env
docker compose up -d --force-recreate

install -m 750 scripts/facturation-mensuelle.sh /usr/local/sbin/
install -m 644 scripts/facturation-mensuelle.{service,timer} /etc/systemd/system/
systemctl daemon-reload && systemctl enable --now facturation-mensuelle.timer
systemctl list-timers facturation-mensuelle.timer
```

Rattraper un mois à la main : `facturation-mensuelle.sh 2026-11`.

Sans secret, la route refuse tout : la génération automatique est simplement
inactive, et « Générer maintenant » reste disponible. Le paramètre « Créer les
brouillons le 1er de chaque mois » permet aussi de la couper par entreprise.

Un récapitulatif part à l'adresse indiquée dans les paramètres quand des
brouillons ont été créés, ou en cas d'erreur.

## Technique

| | |
|---|---|
| Migration | `supabase/migrations/069_facturation_mensuelle.sql` : tables, RLS (MFA + entreprise + administrateur), procédures `SECURITY DEFINER`, bucket |
| Composition | `src/lib/facturation/service.ts` (pur, testé) |
| Données | `src/lib/facturation/donnees.ts` |
| PDF | `src/components/pdf/facture.tsx` (react-pdf) + `src/lib/facturation/pdf.tsx` (page QR swissqrbill, fusion pdf-lib) |
| Routes | `src/app/api/factures/**`, `src/app/api/facturation/tache-mensuelle` |
| Tests | `tests/facturation.test.cjs`, `tests/facturation-pdf.test.cjs`, `tests/security-db-facturation.sql` (base jetable seulement) |

Les écritures passent **toutes** par les procédures de la migration : une
écriture directe dans `factures`, `facture_lignes` ou `facture_sources` est
refusée, même pour l'administrateur. Les montants sont recalculés en base.

> La TVA n'est pas gérée : la facture porte « montant de la facture
> défiscalisé ». Le paramètre « assujetti » ne change que ce libellé.
