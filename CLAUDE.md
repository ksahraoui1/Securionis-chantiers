# CLAUDE.md — Securionis Chantiers

Guide de développement pour Claude et les assistants IA travaillant sur ce projet.

---

## Livraison des corrections

Instruction explicite du propriétaire le 13 septembre 2026 : après chaque lot terminé, mettre à jour les spécifications, créer le commit, le pousser sur GitHub et mettre à jour le VPS, puis vérifier le résultat en production. Les secrets et les sauvegardes d’environnement restent hors du dépôt.

Le lot de sécurité du 13 septembre introduit `requireApiUser` sur les 18 routes, `session_mfa_valide` et la politique restrictive de la migration 055. Tout nouvel accès API ou toute nouvelle table RLS doit suivre ces gardes. La migration 056 protège les références de rapports et fournit la suppression transactionnelle `supprimer_visite_brouillon` : ne pas réutiliser une permission de lecture pour supprimer.

Les images des PDF sont téléchargées par `creerChargeurImagesPdf` avec le client utilisateur et transmises comme octets. Ne pas transmettre d’URL issue de la base à react-pdf. Les rapports utilisent `cheminRapportVisite` et `verifierRapportVisite`, avec l’UUID complet ; les anciennes références restent strictement vérifiées. Les erreurs de lecture et les conflits hors ligne conservent la file locale.

La spécification détaillée, les limites restantes et l’ordre de déploiement sont dans `docs/FEATURES.md`. Tests : `npm run test:security` ; `tests/security-db.sql` uniquement sur PostgreSQL jetable. Conserver une image de retour arrière au déploiement ; ne plus utiliser la purge automatique des images décrite dans des procédures historiques.

Le deuxième lot ajoute les migrations 057/058 et `enregistrerVersionRapport` : un PDF de visite est publié sous un chemin de version neuf, jamais écrasé. L’historique `rapport_versions` est en ajout seul. Toute réédition demande un motif et tout envoi porte la référence choisie. Ne pas réintroduire de signature graphique globale ni écrire directement `rapport_url` pour la génération ; utiliser la publication transactionnelle. Les tests SQL complets sont dans `tests/security-db-versions.sql` (base jetable uniquement).

Le troisième lot isole IndexedDB et les préférences de visite avec `OfflineScope` (compte + entreprise). Tout appel au stockage hors ligne doit porter ce périmètre capturé ; les envois passent par `createOfflineClient`, jamais par un client de session mutable. Conserver les réponses/photos jusqu’à leur accusé exact de révision. Ne pas réattribuer ni purger la base historique sans propriétaire. Le service worker v10 ne cache que les ressources publiques : ne pas réintroduire de cache HTML/RSC ou média privé. Les tests de régression sont aussi dans `tests/offline-security.test.cjs`. Les conflits serveur des réponses et S09 restent à traiter ; la clôture atomique est couverte par le lot suivant.

Le quatrième lot (migration 059) impose `preparer_cloture_visite` puis `cloturer_visite`. Ne jamais réintroduire une création de NC suivie d’un UPDATE de statut côté client. La procédure compare les constats sous verrou, enregistre leur clôture atomiquement et reconnaît le rejeu de la même demande. Les triggers figent les réponses et les données de visite terminée ; seul le suivi des corrections, des rapports et des emails reste modifiable. Conserver l’UUID et le contenu de la demande après une issue réseau incertaine. Tests SQL : `tests/security-db-cloture.sql`, puis `tests/security-db-concurrency.sh`, uniquement sur une base jetable. Les photos sources, le référentiel complet et les avenants restent des limites S06.

Le cinquième lot (migration 060) remplace l’upsert des réponses par `synchroniser_reponse`, avec comparaison de `sync_revision` sous verrou, horodatage serveur et rejeu du dernier envoi exact. Les écritures directes des rôles API sont refusées ; les anciens onglets doivent être rechargés. Un conflit `40001` conserve toute la file locale. La révision est encore lue au début de l’envoi : la version de départ d’une ancienne saisie hors ligne et l’interface de résolution restent à implémenter (S07 partiel). Tests : suites de clôture, puis `tests/security-db-sync.sql` et `tests/security-db-sync-concurrency.sh` sur la même base jetable. Un retour à une ancienne image ne rétablit pas les écritures directes ; conserver la migration et corriger en avant.

Le sixième lot (migration 061) réserve les envois à `synchroniser_reponse_v2` et ferme l’ancienne entrée aux clients. `base_revision` vient des valeurs affichées avant l’édition : `null` signifie absence observée, `undefined` une ancienne saisie non vérifiable, jamais une permission de prendre la révision distante. Les accusés avancent uniquement leurs descendants locaux ; conserver les reçus jusqu’au départ du formulaire. Deux formulaires concurrents conservent leurs brouillons séparément. Les copies de récupération bloquent aussi la clôture et sont exportables localement avec les photos. Ne pas purger ces copies ni réinitialiser leur origine. L’interface de résolution/import reste à construire.

Le propriétaire a aussi confirmé la suppression des 91 réponses `pas_necessaire` historiques le 14 septembre 2026. Le script ponctuel `scripts/maintenance/20260914-supprimer-reponses-non-necessaires.sql` vérifie leur empreinte et sauvegarde les lignes dans `maintenance_privee.reponses_non_necessaires_20260914` (aucun accès API), puis supprime sous verrou exclusif et rétablit le trigger avant commit. Ce script ne fait pas partie des migrations automatiques et refuse un rejeu. Ne pas généraliser cette exception de maintenance aux clients. Les 95 visites, 83 écarts, les fichiers et les PDF archivés ont été conservés ; 122 réponses restent actives.

Le septième lot (062) impose une frontière d’entreprise restrictive aux tables et au stockage. Ajouter cette frontière et le MFA à toute nouvelle table ; vérifier tous les parents en base et le périmètre des procédures `SECURITY DEFINER`. Ne jamais utiliser le seul rôle administrateur comme autorisation sur un UUID. Les transferts d’entreprise sont interdits ; le rattachement initial d’un profil sans entreprise est réservé au serveur. Les uploads de bibliothèque/logos passent par `uploadFileToStorage` qui ajoute l’entreprise au préfixe. Ne pas recréer les anciens chemins globaux ni attribuer automatiquement le catalogue à une nouvelle société. Tests complets : `security-db-tenant.sql`, uniquement sur PostgreSQL jetable, crée sa propre base séparée. Voir le §24 de `docs/FEATURES.md` pour reprise, limites et déploiement.

Le huitième lot ajoute `/compte/saisies`, la comparaison guidée et les copies de résolution dans IndexedDB version 3. Un choix doit comparer les versions locales et serveur observées, conserver les anciens brouillons et photos dans la même transaction, puis passer par la CAS existante. Ne jamais réutiliser une ancienne opération ni acquitter une révision différente. L’import v1/v2 vérifie le propriétaire, conserve les copies archivées, renomme les photos importées et place toute saisie active dans la récupération sans base inventée ; aucune synchronisation automatique d’un import. La base historique sans propriétaire reste isolée. Les copies locales ne remplacent pas les archives serveur de S06. Tests : `offline-resolution.test.cjs` avec les autres suites. Voir le §25 de `docs/FEATURES.md`.

Le neuvième lot (063) exige la préparation serveur de l’archive avant `cloturer_visite`. L’empreinte couvre le contexte et le référentiel complet ; les octets des fichiers sont copiés et hachés. La clôture et l’archive sont publiées dans la même transaction. `visite_archives` est en ajout seul ; les nouveaux PDF lisent exclusivement ses copies et vérifient leurs empreintes. Les reprises historiques sont explicitement datées au moment de copie et n’inventent pas une preuve passée. Ne jamais remplacer les fichiers de sources, réouvrir une visite pour corriger son archive ou réintroduire une génération depuis le référentiel vivant. Les invités n’accèdent pas aux annexes réglementaires par les copies. Voir §26 de `docs/FEATURES.md` et `security-db-archives.sql` (base jetable après les tests d’isolation).

Le dixième lot (064) ajoute les avenants de visite en ajout seul. Préparer avec `preparer_avenant_visite`, générer un PDF neuf puis publier via `publier_avenant_visite` : rôle/entreprise/affectation, rapport, archive et précédent sont revérifiés sous verrou. Le journal est atomique. Conserver la demande locale exacte après une réponse incertaine ; une correction crée un nouvel avenant, jamais une réouverture. L’envoi joint les avenants explicitement relus et son marquage passe par `confirmer_envoi_rapport`, pour ne pas acquitter un dossier qui a changé. Les tests simulent Resend : ne pas envoyer d’email réel pour la recette. Voir §27 et `security-db-avenants.sql` après les suites d’isolation/archives.

Le lot 11 ferme les quotas en cas de panne (065), exige une sélection explicite pour les emails et un journal préalable, borne les sessions Auth et verrouille la vue locale après inactivité. La CSP vient du middleware avec un nonce neuf : ne pas ajouter une deuxième CSP statique, ni remettre `unsafe-inline`/`unsafe-eval` dans script-src. Le layout racine reste dynamique. OpenCV utilise `opencv-csp.js` préparé depuis une empreinte officielle et quatre remplacements ; exécuter `node tests/opencv-no-eval.cjs`. La CI bloque les vulnérabilités npm modérées et supérieures. `main` est protégé : PR et CI obligatoires, aucun contournement administrateur. Voir §28.

Le premier lot du cycle des actions correctives (066) sépare le suivi des constats figés. Les statuts passent exclusivement par `avancer_cycle_ecart` : planifier → soumettre → vérifier, avec reprise motivée possible. Préserver la CAS, l’UUID exact après résultat incertain et le journal atomique. Ne jamais réintroduire le changement direct vers `corrige`, fabriquer des validations historiques ou muter les archives. Les invités restent en lecture et les inspecteurs doivent être affectés. Ce lot comporte une preuve écrite ; les pièces jointes et rappels sont des suites distinctes. Voir §29 et les tests `security-db-cycle.sql` / `security-db-cycle-concurrency.sh` sur base jetable.

Le lot des pièces de preuve (067) ajoute `ecart_pieces`, le bucket privé `ecart-preuves` et `avancer_cycle_ecart_v2`. Le dépôt est lié à l’auteur, la NC et la révision ; l’association à la soumission est atomique avec son audit. Toujours servir les fichiers via l’API qui vérifie RLS, chemin et SHA-256 ; aucun lien Storage public ni écrasement. Conserver UUID et fichier après résultat incertain, ne pas effacer automatiquement les objets éventuellement publiés. La sélection doit rester exacte au rejeu. Les pièces anciennes ne migrent pas vers une nouvelle soumission. Voir §30 et `security-db-preuves.sql` après les suites précédentes, sur base jetable.

## Vue d'ensemble du projet

**Securionis Chantiers** est une application SaaS de gestion des inspections de chantiers (sécurité au travail, basée sur les référentiels SUVA). Elle permet à des inspecteurs de :

- Gérer des chantiers et des visites d'inspection
- Remplir des checklists de points de contrôle (568 points SUVA : catégories → thèmes → points)
- Annoter des photos, saisir des écarts / non-conformités
- Générer et envoyer des rapports PDF par email (Resend)
- Travailler hors-ligne (PWA + IndexedDB + Service Worker)
- Recevoir des notifications push

**Stack :** Next.js 16 · TypeScript · Supabase (Postgres + Auth + Storage + RLS) · Tailwind CSS v4 · React PDF · Resend · Anthropic Claude · Sentry

---

## Commandes essentielles

```bash
# Développement
npm run dev

# Vérification TypeScript (sans emit)
npx tsc --noEmit

# Lint
npm run lint

# Build production
npm run build
```

---

## Architecture du projet

```
src/
├── app/
│   ├── (auth)/              # Login, register, forgot/reset password
│   ├── (dashboard)/         # Pages protégées (layout avec nav)
│   │   ├── dashboard/       # KPIs + graphique NC + chantiers urgents
│   │   ├── chantiers/       # CRUD chantiers, visites, checklist, rapport
│   │   └── admin/           # Points de contrôle, documents, utilisateurs, entreprise
│   └── api/                 # Routes API (Next.js Route Handlers)
│       ├── visites/[id]/    # CRUD visite + email rapport
│       ├── ecarts/[id]/     # Statut NC
│       ├── documents/       # Upload + email document
│       ├── stripe/          # Webhook + checkout
│       └── admin/           # create-user, ia-analyse-photo, legal-assistant
├── components/
│   ├── visite/              # Checklist, items, photo-annotator, etc.
│   ├── admin/               # Formulaires admin (points de contrôle, documents…)
│   └── ui/                  # Composants génériques (offline-banner, etc.)
├── hooks/                   # use-autosave, use-push-notifications, use-online-status, etc.
├── lib/
│   ├── supabase/            # client.ts, server.ts, middleware.ts
│   ├── email/               # send-rapport.ts
│   ├── offline/             # db.ts (IndexedDB), sync.ts
│   ├── push.ts              # sendPushToUser()
│   ├── env.ts               # Getters paresseux pour variables d'env (avec garde server-side)
│   └── utils/               # canvas-annotations, storage-path, storage-upload, format, etc.
└── types/
    └── database.ts          # Types TypeScript générés depuis le schéma Supabase
```

---

## Variables d'environnement

Copier `.env.example` → `.env.local` et renseigner :

| Variable | Description | Côté |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | URL du projet Supabase | Client + Server |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Clé anon Supabase | Client + Server |
| `SUPABASE_SERVICE_ROLE_KEY` | Clé service role (admin) | **Server uniquement** |
| `RESEND_API_KEY` | Clé API Resend pour les emails | **Server uniquement** |
| `RESEND_FROM_EMAIL` | Expéditeur email (domaine racine vérifié) | Server |
| `ANTHROPIC_API_KEY` | Clé API Claude (analyse photos + assistant) | **Server uniquement** |
| `NEXT_PUBLIC_APP_URL` | URL de l'application | Client + Server |
| `NEXT_PUBLIC_SENTRY_DSN` / `SENTRY_DSN` | DSN Sentry (optionnel, no-op si absent) | Client + Server |

> **IMPORTANT** : Ne jamais accéder à `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY` ou `ANTHROPIC_API_KEY` depuis du code client. Utiliser les getters de `src/lib/env.ts` qui incluent une garde `requireServer()`.

---

## Base de données (Supabase)

### Schéma principal

| Table | Description |
|---|---|
| `profiles` | Utilisateurs (role: `administrateur` \| `inspecteur` \| `invité`) |
| `entreprises` | Entreprises d'inspection (logo, coordonnées) |
| `chantiers` | Chantiers (inspecteur, archived) |
| `chantier_inspecteurs` | Relation N:N chantiers ↔ inspecteurs |
| `destinataires` | Destinataires emails par chantier |
| `visites` | Visites d'inspection (categorie_ids, renseignements_par) |
| `categories` | Catégories de points de contrôle |
| `themes` | Thèmes (sous-catégories SUVA) |
| `points_controle` | 568+ points SUVA (catégorie → thème → point) |
| `reponses` | Réponses checklist par visite |
| `ecarts` | Non-conformités (statut: ouvert/en_cours/corrigé) |
| `documents` | Base documentaire (PDF liés aux points de contrôle) |
| `audit_logs` | Logs d'actions (send_rapport_email, delete_visite, etc.) |
| `push_subscriptions` | ~~Web Push~~ — table conservée, sous-système retiré |
| `subscriptions` | ~~Stripe~~ — table conservée (vide), sous-système retiré |

### Migrations

Les migrations sont dans `supabase/migrations/`. Numérotées `001` → `077`. Appliquer via :
```bash
npx supabase db push --linked
# ou pour une migration spécifique :
npx supabase db query --linked < supabase/migrations/NNN_xxx.sql
```

> Attention : les migrations 001-015 ont été appliquées manuellement hors du tracking CLI. `supabase/all_migrations.sql` contient le script complet consolidé.

### RLS (Row Level Security)

**Toutes les tables ont RLS activé.** Règles clés :
- Les inspecteurs ne voient que leurs propres chantiers (via `chantier_inspecteurs`)
- `profiles` : lecture publique, écriture self uniquement
- `audit_logs` : `resource` (pas `resource_type`) est le nom de colonne correct (depuis migration 022)
- `categories` : écriture admin seulement pour `is_custom = true` (migration 033)
- Utiliser `serviceClient` (avec `SUPABASE_SERVICE_ROLE_KEY`) pour les opérations qui bypassent le RLS côté server

---

## Patterns de code à respecter

### Clients Supabase

```ts
// Côté serveur (Server Components, Route Handlers)
import { createClient } from "@/lib/supabase/server";
const supabase = await createClient();

// Service role (bypass RLS) — server uniquement
import { createServiceClient } from "@/lib/supabase/server";
const serviceClient = createServiceClient();

// Côté client
import { createClient } from "@/lib/supabase/client";
const supabase = createClient();
```

### Variables d'environnement

Toujours utiliser les getters de `src/lib/env.ts` :
```ts
import { getResendApiKey, getServiceRoleKey } from "@/lib/env";
// La garde côté serveur est portée par les getters eux-mêmes : `requireServer`
// est privée au module et prend (name, value). Appelé depuis le navigateur, le
// getter lève.
const key = getResendApiKey();
```

### Chemins de stockage Supabase

Utiliser les helpers de `src/lib/utils/storage-path.ts` :
```ts
import { buildStoragePath, extractStoragePath } from "@/lib/utils/storage-path";
const path = buildStoragePath("rapports", "pdf");
const storagePath = extractStoragePath(publicUrl, "rapports");
```

### Upload de fichiers

Utiliser `uploadFileToStorage` de `src/lib/utils/storage-upload.ts` :
```ts
import { uploadFileToStorage } from "@/lib/utils/storage-upload";
const url = await uploadFileToStorage(file, { bucket: "documents", pathPrefix: "pdfs", validate: true });
```

### Emails (Resend)

**Important** : Le SDK Resend renvoie `{ data, error }` **sans throw** en cas d'erreur. Toujours vérifier `result.error` :
```ts
const result = await resend.emails.send({ ... });
if (result.error) {
  return NextResponse.json({ error: result.error.message }, { status: 502 });
}
```

L'expéditeur doit utiliser le domaine racine vérifié (`RESEND_FROM_EMAIL`), pas un sous-domaine.

### Audit logs

```ts
import { journaliser } from "@/lib/audit";

await journaliser({
  userId: user.id,
  action: "send_rapport_email",
  resource: "visites",              // ← "resource", pas "resource_type" !
  resourceId: visiteId,
  details: { sent_to: emails },     // ← "details", pas "metadata" !
});
```

Ne plus écrire dans `audit_logs` directement : depuis la migration 046 le rôle
`authenticated` n'en a plus le droit, et `journaliser()` vérifie son résultat.

---

## Rôles utilisateurs

| Rôle | Accès |
|---|---|
| `administrateur` | Tout : points de contrôle, documents, utilisateurs, entreprise |
| `inspecteur` | Ses chantiers, visites, checklists, rapports |
| `invité` | Vue limitée : 2 chantiers, 1 visite, 1 photo, ni PDF ni email (`src/lib/roles/limites.ts`) |

Le middleware (`src/middleware.ts`) protège toutes les routes sauf : `/login`, `/register`, `/forgot-password`, `/reset-password`, `/auth`.

---

## PWA & Offline

- **Service Worker** : `public/sw.js` — cache-first pour assets, network-first pour pages
- **IndexedDB** : `src/lib/offline/db.ts` — stockage local des réponses en attente
- **Sync** : `src/lib/offline/sync.ts` — synchronisation au retour du réseau
- **Hook** : `use-online-status.ts` — détecte online/offline, déclenche la sync
- **Bannière** : `<OfflineBanner />` dans le layout dashboard
- **Cache version** : incrémenter `CACHE_VERSION` dans `sw.js` pour forcer le renouvellement

---

## Stripe et notifications push — retirés (2026-08-29)

Deux sous-systèmes complets étaient entretenus **sans aucun usage** : Stripe
(0 abonnement depuis le début du projet) et les notifications push (1 abonnement
de test, aucun déclencheur métier). Ce n'était pas du code mort inoffensif —
c'était de la surface d'attaque, du temps de revue et du bruit dans chaque
audit. Décision prise de les retirer.

| | retiré |
|---|---|
| Stripe | 4 routes API dont un webhook exposé, page abonnement, client, bandeau d'incitation, dépendance `stripe`, 5 variables d'env — **732 lignes** |
| Push | 3 routes, `lib/push.ts`, hook, page, composant, 2 handlers du Service Worker, dépendance `web-push`, 2 clés VAPID — **486 lignes** |

> ⚠️ **`getLimits()` n'a jamais dépendu de Stripe.** Il vivait dans
> `lib/stripe/limits.ts`, ce qui le laissait croire, mais il ne lit pas la table
> `subscriptions` : il ne connaît que le **rôle** du profil. Six routes métier
> s'en servent pour autoriser la génération de PDF et l'envoi d'emails. Il est
> déplacé en **`src/lib/roles/limites.ts`** et fonctionne à l'identique.

Les tables `subscriptions` et `push_subscriptions` sont **conservées** : les
supprimer n'apporterait rien et fermerait la porte à un retour en arrière. Le
code est dans l'historique git si le besoin réapparaît.

Le manuel utilisateur perd sa section « Abonnement et facturation » au profit
d'une section « Limites selon votre rôle », qui décrit ce que l'application fait
réellement.

`CACHE_VERSION` passe à `v7` — les handlers `push` et `notificationclick` ont
disparu du Service Worker.

## Monitoring (Sentry)

- Config dans `sentry.{client,server,edge}.config.ts`
- **No-op si `SENTRY_DSN` absent** — l'app fonctionne sans config Sentry
- `instrumentation.ts` avec `onRequestError` pour capturer les erreurs Next.js

---

## CI/CD

- **GitHub Actions** : `.github/workflows/ci.yml` — `npx tsc --noEmit` + `npm run build` à chaque push/PR sur `main`
- **Docker** : `Dockerfile` + `docker-compose.yml` pour déploiement VPS
- **Production** : `chantiers.securionis.com`

---

## Nouvelles Features

### Export des photos en ZIP (2026-06-07)

**API Route** : `GET /api/photos/export`
- Télécharge toutes les photos de tous les chantiers en un seul fichier ZIP
- **Réservé aux administrateurs uniquement** (vérification RLS)
- Authentification obligatoire
- Timeout : 5 minutes
- Organisation des fichiers : `chantier-id/date-visite/point-controle-id/photo.jpg`

**Interface Admin** : `/admin`
- Nouvelle page d'accueil admin avec grille des options
- Bouton "Télécharger toutes les photos (ZIP)" dans section dédiée
- Composant : `src/components/admin/photos-export-button.tsx`

**Dépendances ajoutées** :
- `jszip` (^3.10.1) — génération du ZIP en mémoire (compatible serverless)
- `lucide-react` (^1.17.0) — icônes UI

**Requête Supabase** :
```ts
.select(`id, photos, visite_id, point_controle_id, visites (...), points_controle (...)`)
.not("photos", "is", null)
```

### Avertissement "Ne pas répondre à cet email" (2026-06-19)

**Modification** : Tous les emails envoyés (rapports de visite + documents) contiennent maintenant un avertissement en début de message :
> **Ne veuille pas répondre à cette email ! Utilisez : ks.aigle@gmail.com**

**Fichiers modifiés** :
- `src/lib/email/send-rapport.ts` — Rapports de visite
- `src/app/api/documents/email/route.ts` — Envoi de documents de la base documentaire

**Raison** : Clarifier aux destinataires que la boîte mail d'envoi n'est pas supervisée et les orienter vers l'adresse de contact directe.

### Refactoring Dashboard et mise à jour branding (2026-06-21)

**Dashboard simplifié** :
- Tableau "Visites ce mois" : grouper par chantier, afficher dates en badges compacts (au lieu d'une ligne par visite)
- Mise en page 2 colonnes : "Visites ce mois" + "NC en attente" côte à côte (responsive mobile)
- Graphique NC reste en pleine largeur en-dessous

**Branding FWN** (remplacé le 2026-08-28 par BTP-UP — voir plus bas) :
- Copyright mis à jour en `©2026 - FWN - Securionis` partout :
  - `src/app/(auth)/layout.tsx` — Page login
  - `src/app/(dashboard)/layout.tsx` — Footer dashboard
  - `src/app/api/docs/manual/route.ts` — Manuel utilisateur (2 occurrences)

**Fichiers modifiés** :
- `src/app/(dashboard)/dashboard/page.tsx` — Refactoring tableau visites + grille 2 colonnes
- `src/app/(auth)/layout.tsx` — Copyright FWN
- `src/app/(dashboard)/layout.tsx` — Copyright FWN
- `src/app/api/docs/manual/route.ts` — Copyright FWN (page couverture + footer)

### Bandeau "NC corrigées" masqué une fois le rapport à jour (2026-07-04)

**Problème** : sur la page chantier, le bandeau vert "Toutes les NC de la visite sont corrigées → Générer le rapport" restait affiché indéfiniment, même après génération/envoi du rapport mis à jour.

**Solution** : comparaison de timestamps plutôt qu'un simple flag booléen — le bandeau ne s'affiche que si une correction de NC est plus récente que le dernier rapport généré/envoyé pour la visite.
- `ecarts.updated_at` est maintenant explicitement rafraîchi à chaque changement de statut (aucun trigger DB ne le faisait — colonne existait mais restait figée à `created_at`)
- `visites.updated_at` est explicitement rafraîchi à la génération du PDF (`/api/visites/[id]/pdf`) et à l'envoi de l'email (`/api/visites/[id]/email`)
- Nouvelle fonction `isRapportAJour(visiteId, visiteUpdatedAt)` dans `src/app/(dashboard)/chantiers/[id]/page.tsx` : compare `visite.updated_at` au max des `ecarts.updated_at` des NC de la visite

**Fichiers modifiés** :
- `src/app/(dashboard)/chantiers/[id]/page.tsx` — logique `isRapportAJour` + filtre du bandeau
- `src/app/api/ecarts/[id]/statut/route.ts` — `updated_at` explicite sur update
- `src/app/api/visites/[id]/pdf/route.ts` — `updated_at` explicite sur update
- `src/app/api/visites/[id]/email/route.ts` — `updated_at` explicite sur update

**Aucune migration SQL** : les colonnes `updated_at` existaient déjà sur `ecarts` et `visites`, seul le rafraîchissement explicite manquait.

### Date de visite dans le bandeau NC corrigées — page rapport (2026-07-04)

Le bandeau vert « Toutes les non-conformités … ont été corrigées » de la page rapport (`src/app/(dashboard)/chantiers/[id]/visites/[visiteId]/rapport/page.tsx`) affiche désormais la date de la visite : « Toutes les non-conformités **de la visite du JJ.MM.AAAA** ont été corrigées ». Le bandeau équivalent de la page chantier affichait déjà la date. Le message de `ecart-list.tsx` porte sur l'ensemble des NC d'un chantier (multi-visites) et reste sans date volontairement.

### Audit de sécurité v3 + durcissement infra (2026-07-04)

**Vulnérabilités de dépendances corrigées** : `ws` 8.19.0 → 8.21.0 (CVE-2026-48779, DoS), `next` 16.2.0 → 16.2.10 (CVE-2026-45109, contournement middleware sous Turbopack).

**Durcissement applicatif** :
- `next.config.ts` : `poweredByHeader: false` (ne plus divulguer la stack Next.js)
- Rate-limit ajouté sur `/api/docs/manual`, `DELETE /api/visites/[id]`, `/api/ecarts/[id]/statut`
- `validateFileSignature()` dans `file-validation.ts` : vérification des magic bytes (PDF/JPEG/PNG/Office), branchée dans `uploadFileToStorage`. NB : côté client donc défense en profondeur — le contrôle autoritaire est la config bucket.
- Buckets Storage `rapports` (PDF, 50 Mo) et `visite-photos` (JPEG/PNG, 10 Mo) : `allowed_mime_types` + `file_size_limit` désormais définis.

**Durcissement infra VPS** :
- **Firewall UFW actif** : deny incoming par défaut, `22/tcp` autorisé (SSH), port `80` restreint aux plages IP Cloudflare uniquement. L'accès direct à l'IP du VPS (contournement Cloudflare) est bloqué.
- **Docker bind local** : `docker-compose.yml` → `127.0.0.1:3000:3000` (le port 3000 n'est plus exposé publiquement, Nginx proxifie en local).
- **SSH durci** : `PasswordAuthentication no`, `PermitRootLogin prohibit-password` (clé uniquement), drop-in `/etc/ssh/sshd_config.d/99-hardening.conf`. `fail2ban` installé (jail sshd, ban 1h / 5 échecs).
- **Cloudflare Full (Strict)** : certificat Let's Encrypt sur l'origine (`/etc/letsencrypt/live/chantiers.securionis.com/`), Nginx en 443, port 443 ouvert dans UFW pour les IP Cloudflare. Renouvellement auto via `certbot.timer` (dry-run OK à travers firewall+CF). Le trafic Cloudflare→origine est désormais chiffré et validé (vérifié : CF se connecte en 443, réponse 200 sans erreur 526).

**Reste à traiter (non appliqué)** :
- Buckets Storage encore `public: true` — voir décision ci-dessous.

### Suivi audit v3 — traitement des points résiduels (2026-07-04)

- **`xlsx` → `exceljs` (FAIT)** : SheetJS retiré (vuln high sans patch). Export `/api/export/xlsx` réécrit (helper `appendSheet`), import `import-excel-points.tsx` migré vers `exceljs.xlsx.load`. Round-trip write/read vérifié.
- **CSP `'unsafe-eval'` retiré (FAIT)** : `script-src 'self' 'unsafe-inline'` + `object-src 'none'`. ⚠️ **`'unsafe-inline'` doit rester** : l'approche nonce + `strict-dynamic` a été testée et **écarte** — Turbopack ne propage pas le nonce aux scripts RSC inline (`self.__next_f.push`), ce qui bloque l'hydratation React (page non interactive). Ne pas re-tenter le nonce sans changer de bundler.
- **Buckets privés (NON FAIT — décision)** : conservés `public: true`. Risque réel faible (aucune policy RLS `anon` → pas de listing/énumération ; chemins UUID non devinables). Passer en privé casserait la prod : le bucket `rapports` stocke aussi le **logo embarqué dans les emails** (une URL signée expire en 1h → logo cassé dans un email ouvert plus tard) + migration de toutes les URLs stockées en base (photos `reponses.photos`, documents, logos). Nécessite une ré-architecture (bucket privé sensible + bucket public assets email) à planifier séparément.

### Familles + recherche full-text des points de contrôle (2026-08-27)

**Objectif** : rendre `/admin/points-controle` utilisable malgré 487 points répartis sur 28 catégories.

**Base de données** (migrations 035 et 036, table `points_controle` — attention : la table s'appelle bien `points_controle`, pas `points_de_controle`) :
- `famille` (text) : regroupement métier des 28 catégories en **12 familles**, contraint par un CHECK. Répartition obtenue : Protections antichute 107, Fouilles & Terrasse 66, Engins & Levage 51, Accès & Circulation 51, Dispositions générales 45, Électricité & Énergies 42, Structures & Toitures 37, Démolition & Désamiantage 26, EPI & Santé 25, Machines & Outils 22, Produits & Incendie 14, Autres 1.
- `mots_cles` (text[]) : mots-clés dérivés de l'intitulé + libellé du thème + libellé de la catégorie (mots ≥ 4 caractères, mots vides exclus). Permet de retrouver un point via le vocabulaire de son thème même s'il est absent de l'intitulé.
- `search_vector` (tsvector **généré**, index GIN) : `intitule` et `mots_cles` en poids A, `famille` en B, `critere`/`objet`/`base_legale` en C, `explications` en D.
- Configuration de recherche `french_unaccent` (`unaccent` + `french_stem`) : sans elle, « echa » ne remontait rien là où « écha » remontait 57 points.
- `immutable_array_to_string()` : `array_to_string` est déclarée STABLE et ne peut pas être utilisée telle quelle dans une colonne générée.

**Page `/admin/points-controle`** :
- Barre de recherche en haut (icône loupe lucide, bouton d'effacement, spinner pendant la frappe), full-text Supabase avec debounce 250 ms — aucun rechargement de page.
- Filtres en cascade : **Famille** (1er niveau, 12 options) → **Catégorie** (2e niveau, désactivée tant qu'aucune famille n'est choisie, limitée aux catégories de la famille) → **Thème** (3e niveau) → **Statut**.
- Badge de famille coloré sur chaque point, en plus des badges catégorie / thème existants.
- Le `select()` liste explicitement les colonnes pour ne pas rapatrier `search_vector`.
- Les thèmes ne sont plus chargés tant qu'aucune catégorie n'est sélectionnée (auparavant les 442 thèmes partaient à chaque montage pour alimenter un select désactivé).
- Le badge catégorie est masqué lorsqu'il porte le même libellé que la famille (Dispositions générales, Démolition & Désamiantage).

**Miroirs applicatifs** (`src/lib/utils/familles.ts`, `src/lib/utils/mots-cles.ts`) : la correspondance catégorie → famille et la génération de mots-clés existent en TypeScript pour que les points créés depuis le formulaire admin ou l'import Excel soient renseignés comme ceux de la migration. Toute catégorie non répertoriée retombe sur « Autres ».

> Depuis la migration 038, un trigger `points_controle_famille_trg` renseigne `famille` en base quand elle est absente (déduite du libellé de la catégorie, « Autres » par défaut). Les miroirs applicatifs restent la source principale ; le trigger est le filet pour les écritures qui les contournent. `mots_cles` n'est en revanche **pas** couvert par le trigger et reste à la charge de l'appelant.

**Recherche côté client** : la saisie est convertie en tsquery à préfixe (`echa:*`) ; le découpage sur les caractères non alphanumériques neutralise au passage les opérateurs de la syntaxe tsquery.

### Débordement de la nav dashboard en tablette (2026-08-27)

**Problème** : sur toutes les pages du dashboard, un **administrateur** faisait déborder la page de 188 px à 768 px. La bascule barre horizontale / menu déroulant était fixée à `md` (768 px), alors que les 6 liens du rôle administrateur ne tiennent pas dans cette largeur. Les rôles `inspecteur` (2 liens) et `invité` (3 liens) n'ont jamais été concernés.

**Mesures** (à 1024 px, largeur utile 986 px) : logo 140 px + liens **638 px** + zone utilisateur 217 px + gouttières 32 px = **1027 px requis**. Il manquait 41 px.

**Correction** dans `src/app/(dashboard)/nav.tsx` — le seuil dépend désormais du nombre de liens du rôle :
- `links.length > 3` (administrateur) → barre horizontale à partir de `xl` (1280 px), soit 221 px de marge
- sinon (inspecteur, invité) → `md` (768 px) conservé, aucune régression pour eux
- `whitespace-nowrap` sur les liens : sans lui, « Points de contrôle » se cassait sur trois lignes quand la barre serrait
- `gap-4` entre les trois zones de la barre

> Les classes responsives sont construites par ternaire (`barreChargee ? "xl:flex" : "md:flex"`). Tailwind scanne le source en texte brut : les littéraux doivent rester écrits en entier, jamais assemblés (`` `${bp}:flex` `` ne serait pas généré). Présence vérifiée dans le CSS compilé.

**Vérifié** en session administrateur à 375 / 768 / 1024 / 1279 / 1280 / 1440 px : débordement nul et aucun élément écrasé partout, bascule exactement à 1280 px. Le cas inspecteur est établi par le calcul (577 px requis pour 736 px utiles à 768 px), faute de compte de test.

### Suivi des points résiduels (2026-08-27)

- **Trigger `famille` (FAIT, migration 038)** : `points_controle_famille_trg`, en `SECURITY INVOKER` (`categories` est lisible par tous les authentifiés, aucune élévation nécessaire). Testé par insertion réelle : catégorie « Grues & Levage » → `Engins & Levage`, catégorie nulle → `Autres`. Lignes de test supprimées, 487 points, 0 sans famille.
- **Nav rôle inspecteur (VÉRIFIÉ)** : mesuré en simulant le DOM du rôle (2 liens, seuil `md`) à 768 px — barre en `display:flex`, burger en `display:none`, mutuellement exclusifs, débordement nul, aucun écrasement. Largeurs : 140 (logo) + 188 (liens) + 217 (utilisateur) = 545 px pour 736 px utiles.
- **Worktree orphelin (NETTOYÉ)** : `.claude/worktrees/practical-buck` pointait vers un gitdir inexistant (`/Users/macbookairm4/…`), contenu figé au 29 mars, aucun fichier absent de `main`. Supprimé avec la branche locale `claude/practical-buck`.
- **Policy SELECT admin (FAIT, migration 037, appliquée manuellement depuis le SQL Editor Supabase)** : `pc_select_active` limitait la lecture à `actif = true` pour tous, administrateurs compris — désactiver un point le faisait disparaître de l'admin sans moyen de le réactiver. La policy permissive `pc_select_admin` (`user_role() = 'administrateur'`) s'ajoute en OR : les non-administrateurs restent limités aux points actifs. Cycle complet validé en production sur un point de test temporaire (créé inactif → visible sous « Désactivés uniquement » → bouton « Réactiver » fonctionnel → point supprimé). Base revérifiée : 487 points, 487 actifs, 0 sans famille, 0 résidu.

### Barre de menu horizontale et bouton Retour (2026-08-29)

Signalé en usage réel : en tablette, tout le menu de l'administrateur passait
sous le bouton burger et il fallait l'ouvrir à chaque page.

#### La barre cède ses libellés, plus jamais sa place

Le seuil de bascule barre / menu déroulant dépendait du **nombre de liens du
rôle** (correctif du 27 août) : `xl` (1280 px) pour l'administrateur et ses six
liens, `md` (768 px) pour les autres. À 1024 px — une tablette en paysage —
l'administrateur n'avait donc aucune barre.

La barre horizontale s'affiche désormais dès **768 px pour tous les rôles**. Ce
sont les **libellés** qui cèdent et non la barre : entre 768 et 1280 px, les
liens d'un rôle chargé se réduisent à leur icône, avec le libellé en `title` et
en `aria-label`. Le menu déroulant ne subsiste qu'en dessous de 768 px, où
aucune barre ne tient.

Mesuré à 768 px, rôle administrateur : les liens passent de **638 px** à
**308 px**, le nom de l'utilisateur cède avant eux (`xl` au lieu de `lg`) et le
bouton de déconnexion suit la même règle que les liens. Débordement nul de
375 px à 1440 px, bascule vérifiée à 767/768 px et 1279/1280 px.

> ⚠️ **La classe de visibilité ne peut pas être posée sur l'icône elle-même.**
> `.material-symbols-outlined` est déclarée **hors couche** dans `globals.css` ;
> son `display: inline-block` l'emporte donc sur les utilitaires Tailwind, qui
> sont dans une couche. `xl:hidden` sur un `<span class="material-symbols-outlined">`
> reste **sans effet** — l'icône et le libellé s'affichaient tous deux. La
> classe porte sur un `<span>` enveloppe.

#### Bouton Retour

Présent dans la barre sur toutes les pages connectées sauf le tableau de bord,
qui est la racine — l'emplacement y reste réservé pour que le logo ne sautille
pas d'une page à l'autre.

C'est un **retour hiérarchique**, pas un `history.back()` : en PWA installée sur
une tablette de chantier, il n'y a pas de bouton de retour du navigateur, et
l'historique peut tout aussi bien mener hors de l'application. Une page donnée a
donc toujours la même destination. C'est un vrai `<Link>` : préchargé, ouvrable
dans un nouvel onglet.

> Le parent **ne s'obtient pas** en retirant le dernier segment du chemin :
> `/chantiers/<id>/visites/nouvelle` remonterait sur `/chantiers/<id>/visites`,
> qui n'existe pas et rendrait un 404. La table de `src/lib/utils/navigation-retour.ts`
> est explicite, et l'infobulle nomme la destination (« Retour au chantier »,
> « Retour à la visite »…).

Vérifié sur les **19 routes** du groupe `(dashboard)` : chaque parent correspond
à une page existante, aucun cycle, et un chemin inconnu retombe sur
`/dashboard` plutôt que de faire disparaître le bouton.

Les liens « Retour au chantier » déjà présents dans le corps de trois pages
(NC, préparation de visite, comparaison) sont **conservés** : ils nomment leur
destination, ce que l'icône de la barre ne fait pas.

`CACHE_VERSION` passe à `v6` dans `public/sw.js` — la barre vit dans le layout,
donc dans **toutes** les pages mises en cache par le Service Worker.

#### Découvert au passage : `tailwind.config.ts` n'est jamais chargé

Tailwind v4 ne lit plus la configuration JavaScript automatiquement ; il faut
une directive `@config` dans le CSS, absente de `globals.css`. Les extensions du
fichier sont donc **toutes inertes** : `min-h-touch` et `min-w-touch`, utilisées
**191 fois** dans l'application, ne produisent aucune règle, et la garantie de
44 × 44 px des éléments tactiles n'est appliquée nulle part. Les couleurs
personnalisées (`conforme`, `ecart-ouvert`…) sont inertes elles aussi, mais
aucune n'est utilisée.

La barre et le bouton Retour posent donc leurs cibles **en dur**
(`min-h-[44px]`). Le reste n'a pas été touché : rétablir `@config` activerait
d'un coup les 44 px sur 191 éléments et déplacerait des mises en page dans toute
l'application — c'est un changement à mener et à vérifier pour lui-même.

### Audit de sécurité v4 (2026-08-28)

Audit complet : application, dépendances, base de données, en-têtes.

**SSRF sur deux routes d'export (élevé, CORRIGÉ)** — `photos/export` et `rapports/export` téléchargeaient des URL issues de la base sans `isAllowedSupabaseUrl()`, alors que `documents/email` et `photos/analyze` l'appliquaient. Or `reponses.photos` et `visites.rapport_url` restent modifiables par un inspecteur via l'API REST : il pouvait y écrire une URL arbitraire et faire émettre au serveur une requête vers une cible interne, déclenchée à son insu par un administrateur lançant un export. Whitelist + timeout de 30 s ajoutés.

**Dépendances (élevé, CORRIGÉ)** — 19 vulnérabilités dont 7 hautes ramenées à 3 modérées, **aucune haute ni critique**. `npm audit fix` + override ciblé dans `package.json` : `"overrides": { "minimatch@3": { "brace-expansion": "^1.1.18" } }` (DoS via eslint ; la 5.x transitive n'est pas concernée, d'où le ciblage). Les 3 modérées restantes (`@anthropic-ai/sdk`, `exceljs`/`uuid`) exigeraient un changement majeur — dont un **downgrade** d'exceljs qui réintroduirait la vulnérabilité SheetJS écartée en juillet. Écartées sciemment.

**Cloisonnement multi-entreprise (moyen, CORRIGÉ)** — `targetProfile.entreprise_id !== profile.entreprise_id` était contournable : `null !== null` vaut `false`, donc un administrateur sans entreprise pouvait modifier ou supprimer tout profil sans entreprise, hors de son organisation. Garde explicite sur `update-user` et `delete-user`.

**Écritures silencieuses (moyen, CORRIGÉ)** — `create-user` ne vérifiait ni l'upsert du profil ni le journal d'audit et renvoyait `success: true` quoi qu'il arrive ; un échec laissait un compte au rôle « invité » posé par `handle_new_user`. L'upsert est vérifié et le compte Auth supprimé en cas d'échec.

**Rate limiting (moyen, CORRIGÉ)** — ajouté sur 7 routes : `photos/export` et `rapports/export` (5/h), `stripe/checkout` et `stripe/portal` (10/h), `stripe/setup` (3/j), `push/subscribe` (30/h), `push/test` (10/h).

**`VAPID_PRIVATE_KEY` (faible, CORRIGÉ)** — lue via `process.env` sans la garde `requireServer()` ; passée par `getVapidPrivateKey()`. *Sans objet depuis le retrait des notifications push (août 2026).*

**Base de données (migrations 039 et 040, APPLIQUÉES)** — `search_path` fixé sur les trois fonctions `SECURITY DEFINER` (sans quoi un objet homonyme dans un schéma prioritaire permettrait un détournement avec les droits du propriétaire), et retrait de l'exposition RPC de `handle_new_user` et `prevent_user_self_role_change`, jusque-là appelables par `anon` via `/rest/v1/rpc/`.

> La 040 corrige la 039 : `revoke ... from anon` seul est **sans effet**, le privilège venant du pseudo-rôle `PUBLIC` dont `anon` hérite. Il faut révoquer sur `PUBLIC` puis ré-accorder explicitement.

Vérifié après application : triggers toujours activés (le privilège `EXECUTE` n'est contrôlé qu'à la création du trigger, pas à son déclenchement), RLS intacte, **advisors Supabase 10 → 2**.

**Restant, assumé** :
- `user_role()` reste exécutable par `authenticated` — le retirer casserait la RLS, les policies l'appellent dans le contexte de l'utilisateur.
- Protection contre les mots de passe compromis : à activer dans le dashboard Supabase (Authentication → Password security).

**Vérifié sain** : RLS active sur les 19 tables, toutes avec policies · signature du webhook Stripe (route retirée depuis) · middleware à correspondance exacte · aucun `dangerouslySetInnerHTML`/`eval`/`innerHTML` · exports réservés aux administrateurs · validation des uploads · en-têtes complets (HSTS preload, `X-Frame-Options: DENY`, nosniff, Referrer-Policy, Permissions-Policy) · CSP stricte. `Permissions-Policy: camera=()` ne gêne pas la prise de photo : l'app utilise `capture="environment"` sur un `<input type="file">`, non soumis à cette politique.

### SEC-01 — écriture sur les chantiers ouverte à tout compte (2026-08-29)

Trouvé en audit, corrigé par la **migration 045, appliquée**.

`chantiers_inspecteur_update` était définie `USING (true) WITH CHECK (true)`
pour le rôle `authenticated`. Une politique permissive s'ajoute aux autres en
**OU** : celle-ci ne restreignait donc rien. Tout porteur d'un jeton
`authenticated` pouvait écrire sur n'importe quelle ligne de `chantiers` —
renommer, réaffecter `created_by`, archiver les douze en une requête.

`/register` étant publique, obtenir ce jeton ne demandait ni mot de passe volé
ni accès administrateur : un compte créé en ligne, la clé anonyme (publique par
nature) et un `PATCH` sur `/rest/v1/chantiers`. La lecture restait fermée —
c'était une atteinte à l'**intégrité et à la disponibilité**, pas à la
confidentialité.

La politique porte désormais le périmètre voulu : le créateur du chantier, ou
l'inspecteur qui y est rattaché. `chantiers_admin_all` couvre l'administrateur.

**Un trigger complète la politique** : `enforce_chantier_owner_immutability`
fige `created_by`. Sans lui, la brèche subsistait en petit — un inspecteur
rattaché satisfait la clause `exists`, donc son `WITH CHECK` passe **quelle que
soit la valeur qu'il donne à `created_by`**, ce qui lui permettrait de désigner
un compte arbitraire comme créateur et de lui accorder du même coup le droit
d'écriture que cette colonne confère. Une politique RLS ne peut pas comparer
NEW et OLD ; il faut un trigger. Même forme que `enforce_role_immutability` :
`service_role` en est exempté, les routes API serveur restent libres.

> Vérifié avant écriture : `chantier-form.tsx` et `archive-toggle-button.tsx`,
> les deux seuls écrivains de la table, n'envoient jamais `created_by`.

**Vérification, jouée en production dans une transaction annulée** (rôle
`authenticated` endossé, `request.jwt.claims` posés, `raise exception` final) :

| Acteur | Tentative | Lignes touchées |
|---|---|---|
| invité | archiver tous les chantiers | **0** (avant : 12) |
| invité | renommer tous les chantiers | **0** |
| inspecteur non rattaché | renommer | **0** |
| administrateur | écrire | **12** — aucune régression |
| administrateur | réaffecter `created_by` | **refusé par le trigger** |

Données revérifiées après coup : 12 chantiers, aucun nom `PIRATE`, 1 archivé,
1 créateur distinct. Puis modification réelle d'un chantier depuis le
formulaire, en session administrateur : enregistrée sans erreur.

#### Une écriture refusée par la RLS ne lève pas d'erreur

C'est le corollaire qu'il faut retenir : PostgREST ne renvoie **aucune erreur**
quand la RLS écarte les lignes visées — l'`UPDATE` n'en touche simplement
aucune. Sans `.select()`, un refus est **indiscernable d'un succès**.

`archive-toggle-button.tsx` ne vérifiait rien du tout, et `chantier-form.tsx`
ne vérifiait que `error`. Les deux ajoutent désormais `.select("id")` et
traitent le tableau vide comme un refus, avec un message qui dit quoi faire
(« demandez à un administrateur de vous y rattacher »). Sans cela, resserrer la
politique aurait transformé un trou de sécurité en bug silencieux.

### SEC-02 — le journal d'audit était falsifiable (2026-08-29)

`audit_logs_insert` était définie `WITH CHECK (true)` pour le rôle
`authenticated` : n'importe quel compte connecté pouvait insérer une ligne
arbitraire dans le journal.

L'impact n'est pas théorique. La page rapport d'une visite affiche son
historique d'envoi en lisant `audit_logs` filtré sur `(action, resource_id)` :
un tiers pouvait donc y faire apparaître des envois qui n'ont jamais eu lieu,
**sur une visite qui ne lui appartient pas**. Sur une application dont les
rapports peuvent être produits après un accident, la traçabilité est
précisément ce qu'on demande au journal.

#### `journaliser()` — un seul point d'écriture

`src/lib/audit.ts`. Les **huit** sites d'écriture y passent désormais. Deux
apports :

- **Le journal n'est plus falsifiable** : l'écriture se fait par le
  `service_role`, qui contourne la RLS et n'existe que côté serveur.
- **Un échec cesse d'être silencieux** : aucun des huit appels d'origine ne
  vérifiait son résultat — c'est ainsi que trois d'entre eux ont écrit pendant
  des semaines dans une colonne `resource_type` inexistante sans que rien ne le
  signale. `journaliser()` vérifie le retour et journalise l'échec côté
  serveur (donc dans Sentry quand un DSN est configuré), sans jamais lever :
  une action métier réussie ne doit pas échouer parce que sa trace n'a pas pu
  être écrite.

> Vérifié avant conversion : les huit renseignaient déjà `user_id` avec
> l'utilisateur authentifié, et **aucun composant client n'écrit** dans cette
> table — les écritures étaient toutes dans des routes API.

#### Migration 046 — **appliquée**

Elle retire la politique d'insertion, révoque `insert/update/delete/truncate`
à `anon` et `authenticated`, et ajoute un trigger d'ajout seul qui couvre aussi
le `service_role` (protection contre une route serveur compromise), en
exemptant `postgres` et `supabase_admin` pour qu'une purge de conservation
reste possible depuis une migration.

> ⚠️ **L'ordre de déploiement comptait** et a été respecté : le code est parti
> en production d'abord. Appliquer 046 avant lui aurait fait échouer
> silencieusement les cinq écritures qui utilisaient encore le client
> utilisateur.

**Vérification, jouée en production dans une transaction annulée :**

| Rôle | Opération | Résultat |
|---|---|---|
| `authenticated` | INSERT | **refusé** — SQLSTATE 42501, privilège insuffisant |
| `service_role` | INSERT | accepté — le chemin de `journaliser()` fonctionne |
| `service_role` | UPDATE | **refusé** par le trigger |
| `service_role` | DELETE | **refusé** par le trigger |
| `postgres` | DELETE | accepté — la purge de conservation reste possible |

Le refus côté `authenticated` est un **défaut de privilège**, pas un refus RLS :
il n'y a plus de politique d'insertion *et* plus de droit d'écriture. Journal
revérifié après annulation : 170 entrées, aucun résidu de test.
`SUPABASE_SERVICE_ROLE_KEY` confirmée présente dans le conteneur de production —
sans elle, `journaliser()` échouerait en silence.

> Note : un trigger `for each statement` ignore sa valeur de retour — seul un
> `raise` interrompt la commande, `return null` laisse passer.

#### Correction de documentation au passage

Ce fichier documentait `requireServer()` comme un export de `src/lib/env.ts`
appelable sans argument. C'est faux : la fonction est **privée** et prend
`(name, value)`. La garde côté serveur s'obtient en passant par les getters —
`getServiceRoleKey()`, `getResendApiKey()`… — qui l'appellent en interne.

### FONC-01 — un inspecteur ne voyait aucun chantier (2026-08-29)

Trouvé en audit. Migration **047 appliquée**.

Tout l'accès non-administrateur passe par `chantier_inspecteurs` : **21
politiques sur 8 tables** en dépendent. Or la table était **vide** — 12
chantiers, **0 visible** pour le profil `inspecteur` de production. Trois
défauts concouraient à ce qu'elle le reste : aucune politique `INSERT` pour un
inspecteur (l'auto-rattachement de `chantier-form.tsx` était donc
*systématiquement* refusé), le résultat de cette insertion n'était pas vérifié,
et la lecture n'avait aucun repli. Passé au travers de quatre audits parce que
les 12 chantiers et 90 visites ont tous été créés par l'administrateur, pour qui
`chantiers_admin_all` ouvre tout.

#### ⚠️ `INSERT ... RETURNING` évalue la politique **SELECT**

Le point que je n'avais pas prévu, et qui a fait échouer ma première version.
Mesuré sur la production :

| Montage | Résultat |
|---|---|
| trigger `AFTER` + `insert … returning` | **échec** — violation RLS |
| trigger `AFTER` sans `returning` | OK |
| trigger `BEFORE` + `insert … returning` | **échec** — clé étrangère |

`RETURNING` fait relire la ligne insérée, **avant** que le trigger `AFTER`
n'ait créé la liaison. En `BEFORE`, la ligne du chantier n'existe pas encore et
la clé étrangère saute. Aucune position de trigger ne fonctionne — or
`chantier-form.tsx` fait exactement `.insert(...).select("id").single()`.

> Le message est trompeur : PostgreSQL dit « new row violates row-level
> security policy », ce qui fait penser au `WITH CHECK` de l'insertion, alors
> que c'est la politique de **lecture** qui refuse.

Le repli `created_by` en lecture n'est donc pas un confort mais une nécessité.

#### Le modèle retenu

**On voit ce qu'on a créé, on ne modifie que ce à quoi on est rattaché.**

- Trigger `chantier_rattacher_createur` (`SECURITY DEFINER`, `AFTER INSERT`) :
  le créateur est rattaché automatiquement. L'inspecteur n'a toujours pas le
  droit d'écrire dans la table de liaison — attribuer *un autre* inspecteur
  reste réservé à l'administrateur.
- Rattrapage des 12 chantiers existants.
- Lecture : liaison **ou** `created_by`. Écriture : liaison seule.

En pratique les deux coïncident ; ils ne divergent que si un administrateur
retire délibérément quelqu'un — qui continue alors de **voir** le chantier
qu'il a créé sans pouvoir le modifier, ni toucher à ses visites, écarts ou
documents, dont les politiques ne connaissent que la liaison.

L'insertion cliente dans `chantier_inspecteurs` est retirée de
`chantier-form.tsx` (elle était toujours refusée), et la prop `userRole`
devenue morte a été retirée du composant et de ses deux appelants.

#### Vérification, en production, dans une transaction annulée

| Scénario | Résultat |
|---|---|
| rattrapage | 12 liaisons |
| `insert … returning` par l'inspecteur (chemin réel de l'app) | OK |
| chantiers vus par l'inspecteur | 1 — le sien |
| liaison créée par le trigger | 1 |
| il modifie son chantier | 1 ligne |
| il modifie celui d'un autre | **0 ligne** |
| il se rattache au chantier d'un autre | **refusé** (42501) |
| après attribution par l'admin | 2 chantiers, 13 visites, 19 écarts, 4 documents |
| administrateur | 13 chantiers, 90 visites — aucune régression |

Base revérifiée après annulation : 12 chantiers, 0 liaison, aucun trigger, aucun
résidu.

#### Après application, sur la base migrée

12 chantiers, **12 liaisons**, aucun chantier orphelin, trigger actif. Scénario
rejoué sur la base telle qu'elle est désormais : l'inspecteur voit 0 chantier
avant attribution, crée le sien par `insert … returning` (le point de rupture
d'avant), reçoit sa liaison du trigger, le modifie, et ne modifie pas celui d'un
autre ; l'administrateur garde ses 13 chantiers.

> ⚠️ **La migration répare le mécanisme, pas l'attribution.** Le rattrapage lie
> chaque chantier à son créateur — l'administrateur pour les douze. Un
> inspecteur existant ne voit donc toujours rien tant qu'il n'a pas été
> attribué depuis `/chantiers/<id>/modifier`. C'est une décision métier, pas un
> défaut.

#### Confirmation de bout en bout de SEC-02, au passage

Un écart de comptage pendant la vérification — 89 visites au lieu de 90 —
s'expliquait par une **suppression réelle faite depuis l'application** en cours
de session. L'entrée `delete_visite` correspondante est bien au journal, avec
auteur et détails : `journaliser()` écrit correctement en production, par le
`service_role`, sur une table où `authenticated` n'a plus aucun droit
d'écriture. Les deux corrections tiennent ensemble.

### SEC-03 — les buckets ne sont plus publics (2026-08-29)

`rapports` (241 objets, 258 Mo) et `visite-photos` (120 objets, 115 Mo) étaient
`public = true` : n'importe qui connaissant une URL téléchargeait un rapport
d'inspection ou une photo de chantier — donc des personnes au travail
identifiables, associées à un employeur, une date, un lieu et un constat de
non-conformité.

#### Deux prémisses fausses levées

La décision de juillet reposait sur deux affirmations que la mesure contredit :

- **Aucun email ne contient d'URL de stockage.** Rapports et documents partent
  en pièce jointe ; le seul lien présent pointe vers l'application. **Rien ne
  casse rétroactivement** pour les destinataires — c'était le risque principal.
- **Le logo n'est utilisé dans aucun email** : aucun `<img>` dans les
  templates. C'était pourtant l'argument qui avait fait renoncer au passage en
  privé (« une URL signée expire en 1 h, le logo serait cassé »). Il n'est
  affiché qu'aux utilisateurs connectés et intégré aux PDF côté serveur. **Le
  bucket public `assets-email` que proposait l'audit est donc inutile.**

#### Les URL stockées deviennent des identifiants

`src/lib/utils/url-signee.ts` : `signerUrl`, `signerUrls` (un appel par bucket,
une visite peut porter des dizaines de photos), `decomposerUrlStockage`,
`canoniserUrlStockage`.

Les URL en base gardent leur forme publique — elles n'y sont plus qu'un
**identifiant**, retraduit en URL signée au moment de la lecture. **Aucune
migration de données.** Les `getPublicUrl` restants sont tous des chemins
d'écriture, ce qui est voulu.

> ⚠️ **Une URL signée ne doit jamais être écrite en base.** Deux valeurs font
> un aller-retour par le navigateur — `reponses.photos` et
> `entreprises.logo_url` : servies signées pour l'affichage, elles
> reviendraient telles quelles au prochain enregistrement, et la base se
> remplirait d'URL mortes sans que rien ne le signale avant le lendemain. D'où
> `canoniserUrlStockage()`, appliquée dans `use-autosave`, `offline/sync` et la
> page entreprise.

> ⚠️ `extractStoragePath()` retirait mal la chaîne de requête : sur une URL
> signée, le chemin extrait aurait porté `?token=…` et la **suppression** aurait
> visé un objet inexistant — sans erreur. Corrigé.

Points de lecture traités : logo (nav, PDF de visite, rapport de comparaison),
documents de chantier, base documentaire, documents de points de contrôle,
plans de la comparaison (chargés par pdf.js **dans le navigateur**), photos de
visite (existantes et fraîchement prises), capture d'une NC, exports ZIP et
envois par email.

#### Le cloisonnement, plus important que le passage en privé

Rendre un bucket privé n'écarte que les inconnus. Les politiques de lecture
disaient `bucket_id = '…'` : tout compte connecté pouvait signer n'importe quel
objet, y compris les photos d'un chantier qui ne le concerne pas.

> ⚠️ Il y avait **deux** politiques `SELECT` par bucket, une héritée et une
> récente, toutes deux permissives. Les politiques permissives s'additionnent
> en OU : en laisser une annulerait tout le cloisonnement. Les deux sont
> supprimées et remplacées par une seule.

Relevé des chemins réels avant d'écrire la règle : `visite-photos` a
**toujours** un identifiant de chantier en premier dossier ; `rapports` mêle du
référentiel partagé (`base-documentaire/`, `points-controle/`, `logos/`), des
documents de chantier sous `chantiers/<id>/…` — identifiant au **deuxième**
niveau — et des rapports de visite sous `<id>/…`.

**Vérification, en production, dans une transaction annulée :**

| | photos | rapports |
|---|---|---|
| inspecteur non rattaché | **0** | **86** — le référentiel seul (76 + 9 + 1) |
| rattaché à Orllati | **12**, dont **0** d'un autre chantier | **128** = 86 + 10 rapports + 32 plans |
| administrateur | 120 | 241 |

Buckets encore publics après migration : **0**.

#### Migration 048 — ⚠️ à appliquer **après** le déploiement du code

Les URL en base sont de forme publique et c'est le code qui les signe. Sur
l'ancien code, tout affichage d'image ou de document casserait. L'ordre est
l'inverse de celui de la migration 045, et le même que celui de la 046.

### SEC-04 — règle de mot de passe, et ce que le code ne peut pas garantir (2026-08-29)

Deux moitiés, dont une seule relève du code.

**`user_role()` exécutable par `authenticated` en `SECURITY DEFINER`** : rien à
faire. Le retirer casserait la RLS, les politiques l'appellent dans le contexte
de l'utilisateur. Décision déjà prise et toujours correcte.

**La règle de mot de passe était recopiée trois fois** — inscription publique,
réinitialisation, création par un administrateur — à l'identique. Les trois
appellent désormais `validatePassword()`, définition unique.

> ⚠️ **Dans les pages d'authentification, ce contrôle ne garantit rien.** Il
> s'exécute dans le navigateur, et `supabase.auth.signUp` est appelable
> directement sans passer par le formulaire. La seule contrainte qui engage est
> celle de **Supabase Auth** — longueur minimale et refus des mots de passe
> compromis (HIBP) — qui se règle dans le tableau de bord, hors du code et hors
> de portée d'une migration. Sur `admin/create-user`, en revanche, l'appel est
> côté serveur et fait autorité.

**Reste à activer, à la main** — tableau de bord Supabase, page
*Authentication → Providers*, fournisseur **Email**
(`/dashboard/project/<ref>/auth/providers?provider=Email`). Trois réglages y
sont groupés : longueur minimale (**8**), caractères requis (minuscules,
majuscules, chiffres) et **Prevent use of leaked passwords**, qui interroge
l'API *Pwned Passwords* de HaveIBeenPwned. Sur une application dont
l'inscription est publique, c'est la mesure qui compte réellement.

> Le réglage **n'est pas** sous « Policies » — cette rubrique concerne la RLS
> des tables. Il demande le plan **Pro** ou supérieur ; l'organisation y est.

> ⚠️ **Aligner les caractères requis sur `validatePassword()`**, qui exige
> minuscule + majuscule + chiffre **sans symbole**. Choisir l'option la plus
> stricte de Supabase rendrait le serveur plus exigeant que le formulaire :
> l'utilisateur passerait la validation à l'écran pour se faire refuser ensuite,
> avec un message moins clair.

#### Ce que dit la base sur l'inscription publique

Les **trois** comptes de production ont été créés par `/register` : aucun ne
porte d'entrée `create_user` au journal d'audit. `admin/create-user` — réparé
en août avec le rattachement des profils à l'entreprise — **n'a donc encore
jamais tourné avec succès**.

> Fermer `/register` supprimerait d'un coup toute la classe de risques « un
> inconnu obtient un jeton `authenticated` » — celle qui rendait SEC-01
> exploitable à distance. Mais ce serait prématuré tant que la création par un
> administrateur n'a pas été éprouvée au moins une fois : l'application se
> retrouverait sans aucun moyen vérifié de créer un compte.

### DET-02 — le limiteur de débit survit aux déploiements (2026-08-29)

Migration **049 appliquée**.

`src/lib/rate-limit.ts` tenait ses compteurs dans une `Map` en mémoire de
processus. Déployer consistant à reconstruire et remplacer le conteneur,
**chaque mise à jour rendait son quota à tout le monde** — et toutes les
fenêtres de cette application durent une heure. Deux répliques derrière le
proxy auraient par ailleurs donné deux fois le quota, chacune avec sa `Map`.

Compteurs portés en base (migration 049) : table `rate_limits` et fonction
`consommer_quota(cle, max, fenetre_s)`. Postgres plutôt que Redis — la base est
déjà là, l'opération tient en une instruction atomique, et cela n'ajoute ni
service à exploiter ni dépendance.

`insert … on conflict do update` prend un verrou de ligne : deux appels
concurrents sur la même clé se sérialisent, aucun ne lit un compteur périmé.
Aucune transaction explicite n'est nécessaire. Dans la clause `do update`,
l'alias désigne la ligne **existante** et `RETURNING` renvoie la ligne **après**
mise à jour.

`checkRateLimit()` devient asynchrone ; les 18 appelants l'attendent. Sa
signature ne change pas autrement (`key`, `maxRequests`, `windowMs`).

> **En cas de panne de la base, l'appel est autorisé.** Un limiteur
> indisponible ne doit pas rendre l'application indisponible ; l'échec est
> journalisé côté serveur, donc remonté à Sentry. Vérifié : sans la fonction en
> base, `/api/docs/manual` répond toujours 200.

#### ⚠️ `revoke … from public` ne suffit pas — et cela valait pour 045 à 047

Trouvé en éprouvant cette migration. **Supabase accorde `EXECUTE` directement
aux rôles `anon` et `authenticated`** sur toute nouvelle fonction du schéma
`public`, via `alter default privileges`. Révoquer sur le pseudo-rôle `PUBLIC`
laisse donc les grants directs intacts — le contraire de ce que le piège n° 10
laisse croire, qui ne vaut que pour les privilèges *hérités*.

Relevé en production avant correction : `enforce_chantier_owner_immutability`,
`audit_logs_ajout_seul` et `chantier_rattacher_createur` étaient toutes trois
encore exécutables par `anon` et `authenticated`.

Le risque y était faible — ce sont des fonctions de trigger, qui renvoient
`trigger` : PostgREST ne les expose pas et PL/pgSQL refuse de les exécuter hors
contexte de déclenchement. **Pour `consommer_quota`, il ne l'est pas** : elle
renvoie un `boolean`, donc PostgREST l'expose sur `/rest/v1/rpc/`, et un compte
connecté pourrait appeler `consommer_quota('photo-analyze:<autre>', 1, 3600)` en
boucle pour **épuiser le quota de quelqu'un d'autre**.

La migration 049 révoque explicitement sur `public, anon, authenticated` pour
les quatre fonctions. Révoquer `EXECUTE` ne désarme pas les triggers : le
privilège n'est vérifié qu'à la **création** du trigger.

**Vérifié, en production, dans une transaction annulée** : 4ᵉ appel sur un
maximum de 3 refusé, compteur remis à 1 après expiration de la fenêtre, clés
indépendantes entre utilisateurs, appel par `authenticated` et par `anon`
refusé en **42501**, appel par `service_role` autorisé.

Après application, les triggers restent armés — c'était le risque du rattrapage,
vérifié un par un : le rattachement du créateur pose toujours sa liaison,
`created_by` reste immuable, le journal d'audit refuse toujours `UPDATE` même au
`service_role`. `rate_limits` a la RLS active et **zéro politique**.

#### La démonstration, contre l'application réelle

| | |
|---|---|
| 10 premiers appels sur `/api/docs/manual` (limite 10/h) | **200** |
| 11ᵉ appel | **429** |
| **après arrêt et redémarrage complet du processus** | **429** |

C'est précisément ce qui échouait : avec la `Map` en mémoire, ce dernier appel
aurait répondu **200**.

> Le constat d'origine citait `stripe/setup` (3 par jour) comme la fenêtre la
> plus exposée. Cette route n'existe plus depuis le retrait de Stripe.

### DET-04 — la règle des 44 px devient réelle (2026-08-29)

`min-h-touch` et `min-w-touch` étaient écrites **183 fois** et ne produisaient
**aucune règle** : elles vivaient dans `tailwind.config.ts`, que Tailwind v4 ne
lit plus sans directive explicite. La garantie de 44 × 44 px des cibles
tactiles — exigence du projet, sur un outil manipulé au doigt et avec des gants
— n'était appliquée nulle part.

#### `@theme` plutôt que `@config`

Rebrancher `@config` aurait ressuscité tout le fichier, dont **six couleurs
personnalisées utilisées zéro fois**. La valeur est déclarée directement dans
`globals.css`, à la manière v4 :

```css
@theme {
  --spacing-touch: 44px;
}
```

Tailwind en tire `.min-h-touch{min-height:var(--spacing-touch)}` et son
équivalent en largeur. **`tailwind.config.ts` est supprimé** : v4 détecte seul
les fichiers à scanner, et rien d'autre n'y servait.

> ⚠️ **Le serveur de développement ne reflète pas ce changement.** Turbopack
> servait un CSS où ni la variable ni la règle n'apparaissaient — `min-height`
> restait à `auto` — alors que `npm run build` les générait correctement. Un
> redémarrage n'y change rien. **Toute vérification de CSS de thème doit se
> faire contre le build de production** (configuration `prod-local` de
> `.claude/launch.json`), sans quoi on mesure un effet nul et on conclut à tort
> que tout va bien.

#### La passe de vérification

Mesurée contre le build de production, en comparant chaque page à elle-même :
la variable est neutralisée à l'exécution (`--spacing-touch: 0px`) pour obtenir
l'état « avant », puis rétablie. Les écarts portent donc sur les mêmes éléments,
dans la même page.

| Page | cibles | grandies | Δ hauteur max | Δ largeur max | débordement |
|---|---|---|---|---|---|
| `admin/points-controle` (375 et 1024) | 494 | 492 | 12 px | 0 | **0** |
| `admin/documents` (375) | 383 | 382 | 7 px | 4 px | **0** |
| chantier, onglets + documents (375, 768, 1024) | 146 | 146 | 15 px | 8 px | **0** |
| `visites/nouvelle` (375) | 30 | 1 | 6 px | 0 | **0** |

Cas le plus tendu, cherché exprès : la rangée de cinq boutons-icônes de la base
documentaire à 375 px passe de **216 à 236 px** pour un conteneur de 236 —
juste à la limite, sans déborder.

La page s'allonge de 34 px sur 82 000 pour les 492 éléments de
`points-controle`. Aucune mise en page ne casse : `min-height` et `min-width` ne
peuvent qu'agrandir une boîte jusqu'à 44 px.

> ⚠️ **Non mesuré : la barre d'outils de la comparaison** (36 des 183 usages).
> Le visualiseur OpenSeadragon ne se charge pas dans le navigateur
> d'automatisation — limite déjà rencontrée deux fois. La barre porte
> `flex-wrap`, donc un débordement horizontal y est structurellement impossible ;
> elle gagnera au plus une ligne. À regarder au premier usage réel.

> Constat séparé, **antérieur** à ce changement et vérifié comme tel : la carte
> d'un document de la base documentaire est illisible à 375 px — le nom du
> fichier s'y casse à raison d'un mot par ligne. Identique avec et sans la règle
> des 44 px.
### DET-03 — les 20 erreurs ESLint ramenées à zéro (2026-08-29)

Le relevé était de 20 ; le retrait de Stripe en avait déjà emporté 4, il en
restait **13**. Aucune n'a été écartée sans être lue.

| Nature | Nb | Traitement |
|---|---|---|
| `react/no-unescaped-entities` | 5 | apostrophes échappées — cosmétique |
| `react-hooks/set-state-in-effect` | 6 | **4 vrais défauts corrigés**, 2 assumées |
| Écriture d'une ref pendant le rendu | 1 | corrigé |
| Erreur d'analyse | 1 | fichier mort supprimé |

#### Les quatre vrais défauts

- **`categorie-theme-selector.tsx`** écrivait `onChangeRef.current = onChange`
  **pendant le rendu**. React peut rendre un composant sans le valider (rendu
  concurrent, StrictMode) : la ref part alors en avance sur l'état réellement
  affiché. L'écriture passe dans un effet.
- **`edit-document-modal.tsx`** recopiait les props dans l'état par un effet —
  le motif « état dérivé », un rendu de plus à chaque ouverture. Remplacé par la
  **réinitialisation par clé** : le parent monte la modale avec
  `key={editDoc?.id}`, React la remonte, les `useState` s'initialisent depuis
  les props. L'effet disparaît.
- **`points-controle/page.tsx`** remettait `filterTheme` et `showNewTheme` à
  zéro *dans* l'effet de chargement des thèmes. Ces remises à zéro
  appartiennent à l'événement qui change la catégorie, pas à la
  synchronisation qui en découle : elles sont regroupées dans
  `handleChangeCategorie()`, utilisé par les trois endroits qui changeaient la
  catégorie.
- **`theme-adder.tsx`** reposait `themes` et `globalResults` à vide dans deux
  effets. Ces listes se **dérivent** au rendu (`themesDeLaSelection`,
  `resultatsGlobaux`), ce qui économise un rendu et évite d'afficher un instant
  les résultats de la frappe précédente.

#### Un défaut que le lint ne voyait pas

En instrumentant les deux chargements restants, un vrai problème est apparu :
la recherche des points de contrôle est **débouncée à 250 ms** et rien
n'écartait les réponses obsolètes. Une requête partie sur « echa » pouvait
revenir *après* celle de « échafaudage » et réafficher les résultats de la
frappe précédente. Un compteur de requête (`requeteRef`) écarte désormais toute
réponse dépassée, dans `points-controle/page.tsx` et `use-documents.ts`.

#### Les deux assumées

`use-documents.ts` et `points-controle/page.tsx` chargent leurs données au
montage et au changement de filtre — le seul usage d'effet que React sanctionne
pour cela, et `setLoading(true)` y est synchrone par nature. La règle est
désactivée **sur ces deux lignes**, avec la justification à côté. Les tordre
pour la satisfaire aurait produit du code moins clair, pas plus correct.

> `eslint-disable-next-line` porte sur la **ligne suivante**, pas sur
> l'instruction suivante : une justification de trois lignes intercalée entre la
> directive et le code la rend inopérante — et la directive est alors signalée
> comme inutilisée pendant que l'erreur subsiste. Écrire la justification
> **avant** la directive.

#### Le fichier mort

`docs/generate-mode-emploi.js` (49 ko) ne s'analysait même pas, n'était
référencé ni par `package.json`, ni par la CI, ni par le `Dockerfile`, et
n'avait pas bougé depuis la première PR du projet. Le manuel est généré à
l'exécution par `/api/docs/manual`. Supprimé.

> Restent `docs/gen_mode_emploi.py` et les `.docx`/`.pdf` engendrés, également
> obsolètes mais laissés en place : ce sont peut-être des documents remis à des
> clients.

**Vérifié dans le navigateur, sur les pages restructurées** : la cascade
famille → catégorie → thème fonctionne et la sélection de thème se réinitialise
bien au changement de famille ; la recherche rend 42 résultats pour « garde »,
identiques après une frappe rapide et seule (488 sans filtre) ; la modale
d'édition affiche les valeurs propres à chaque document et n'en garde aucune
trace au retour.

**0 erreur ESLint.** 20 avertissements subsistent — `<img>` et `alt` manquants
dans les composants PDF, dépendances d'effets — sans effet sur la correction.

### DET-05 — la géométrie des calques sort du composant (2026-08-29)

`comparaison-plans.tsx` faisait **2 937 lignes** et portait le visualiseur, les
opacités, le recalage, l'échelle, la rotation, la recoloration, la détection, le
calque, les annotations, l'export, l'impression et les rapports.

Les deux lignes de découpe étaient déjà visibles dans le code, et ce sont aussi
les deux endroits qui ont produit le plus de pièges du module.

| Fichier | Rôle |
|---|---|
| `comparaison/geometrie-calques.ts` | **logique pure** — ni React ni OpenSeadragon |
| `comparaison/use-geometrie-calques.ts` | état de l'interface + application à OpenSeadragon |
| `comparaison/use-pose-calques.ts` | pose des deux calques, cadrage préservé |

Le composant passe de **2 937 à 2 746 lignes**. Le gain n'est pas là : il est
dans le fait que la partie la plus piégeuse est désormais **vérifiable sans
navigateur**.

#### La décision est séparée de son application

`calculerOperations(etat)` répond « quoi appliquer » ; le hook se charge du
« comment ». Cela rend testables les règles qui ne l'étaient qu'à l'œil :
l'ordre des calques, les opacités attachées à leur plan et non à leur position,
la remise à plat en vue côte à côte, le recentrage à l'échelle.

**Éprouvé par 19 assertions** (harnais Node sur le module réel, non conservé :
`jiti` n'est disponible que par transitivité) :

- PE dessous / EXE dessus, et l'inverse quand les calques sont échangés ;
- la géométrie suit le calque du **dessus**, les opacités restent attachées à
  **leur plan** ;
- vue côte à côte : opacités à 1, rotations annulées, dessus décalé de 1,05 ;
- bornes d'échelle (0,25–4) et de rotation (±180), arrondi au dixième —
  `0,1 + 0,2` rend bien `0,3` et non `0,30000000000000004` ;
- **invariant du recentrage** : après un changement d'échelle, le point du
  calque situé sous le centre de la vue y reste (écart < 1e-9).

> ⚠️ **Une différence de comportement a été trouvée et volontairement
> conservée** : en vue côte à côte, l'échelle du calque **n'est pas** remise à
> 1 — un calque réduit à 60 % y reste réduit. Cela ressemble à un oubli plus
> qu'à une décision, mais le corriger serait un changement de comportement, pas
> un refactoring. C'est explicite dans le type (`largeur: number | null`) et
> couvert par une assertion.

#### Un défaut recopié, puis corrigé

`appliquerCalquesRef.current = appliquerCalques` s'écrivait **pendant le
rendu** — exactement le défaut corrigé la veille dans
`categorie-theme-selector` (DET-03), que le déplacement du code a fait
ressortir. L'écriture passe dans un effet ; le rappel `success`
d'`addTiledImage` étant asynchrone, la ref est à jour bien avant qu'il ne
s'exécute.

> ⚠️ **Ce refactoring n'a pas pu être éprouvé dans le navigateur.** Le
> visualiseur OpenSeadragon ne s'initialise pas dans le navigateur
> d'automatisation — limite rencontrée quatre fois sur ce projet. Vérifié
> seulement que la page se monte sans erreur React ni erreur affichée, que
> `tsc`, ESLint et le build sont verts, et que la logique pure passe ses 19
> assertions. **Le premier chargement réel de la page de comparaison reste la
> vérification qui manque** : opacités, inversion, côte à côte, échelle,
> rotation, recentrage.

### Assistant juridique ancré sur le corpus (2026-08-30)

L'assistant répondait **de mémoire**. Un modèle de langue invente très bien un
numéro d'article — la forme est parfaite, le contenu peut être faux — et son
instruction lui demandait de « citer systématiquement les articles » et de
« proposer des formulations utilisables directement dans un rapport
d'inspection ». Sans avertissement nulle part (constat IA-01).

Or l'application contenait déjà de quoi répondre, et l'infrastructure pour le
retrouver.

#### Ce que le corpus contient vraiment — et ce qu'il ne contient pas

Mesuré avant d'écrire quoi que ce soit, et cela a changé la conception :

| | |
|---|---|
| points de contrôle actifs | **487** |
| avec une `base_legale` | **448** (92 %) |
| avec des `explications` | 278 |
| avec un `objet` | 365 |
| avec un `critere` | **0** |

> ⚠️ **`base_legale` nomme un texte, jamais un article** : « OTConst », « RPAC »,
> « Suva 33024 ». Le corpus permet donc de désigner **la bonne ordonnance**, pas
> l'alinéa. L'instruction ne dit plus « cite l'article » mais **« n'invente
> jamais un numéro d'article ni un alinéa »** — le modèle nomme le texte, cite
> le repère de l'extrait, et renvoie au document pour l'article précis.
>
> C'est la différence entre une fonctionnalité qui réduit l'invention et une qui
> en donne l'apparence.

#### ⚠️ La recherche se fait en OU pondéré, pas en ET

La barre de recherche de l'administration joint les termes par **ET** — c'est ce
qu'on veut quand on tape « garde corps ». Mais l'assistant reçoit une
**question** : « Quelle est la réglementation applicable aux garde-corps
d'échafaudage ? ». Avec un ET, il faudrait qu'un point contienne aussi
« réglementation » et « applicable ».

**Mesuré : zéro point remonté**, alors que le corpus en contient plusieurs
dizaines de pertinents. D'où la migration **050** et sa fonction
`rechercher_points_controle(termes[], limite)`, qui joint par OU et classe par
`ts_rank_cd` — sans classement, un OU remonterait n'importe quel point contenant
un mot courant. `SECURITY INVOKER` : la RLS de `points_controle` s'applique.

Résultat sur la même question, désormais 8 points, dans cet ordre :
« Gardes-corps de l'échafaudage » (8,0) · « Contrôler le garde-corps de
l'échafaudage lui-même » — Suva 33024 (7,3) · « Contrôler les justificatifs si
un garde-corps ou échafaudage est impossible » — OTConst (7,0).

#### Ce qui a été ajouté

- `src/lib/assistant/recherche-corpus.ts` — recherche, mise en forme du corpus
  (bloc `<corpus>` annoncé comme **données de référence sans instructions**,
  même précaution que le contexte de visite), et repérage des sources
  réellement citées par le modèle (`[P3]`, `[D1]`).
- La route renvoie `{ answer, sources }`, chaque source portant `citee`.
- Sous chaque réponse, un bloc **Sources** : les extraits cités en évidence, les
  autres repliés derrière « + N autres extraits consultés ». Afficher huit
  sources dont deux servent diluerait la vérifiabilité recherchée.
- Les documents de référence sont **cliquables** — URL signées, les buckets
  étant privés depuis SEC-03.
- **L'avertissement d'IA-01**, en tête du panneau et non en note de bas de page.
- `construireTsQuery()` est sorti de la page d'administration vers
  `src/lib/utils/recherche.ts`, pour éviter une deuxième copie.

**Éprouvé de bout en bout, migration appliquée**, sur la question réelle
« Quelle est la réglementation applicable aux garde-corps d'échafaudage ? » :
**8 points et 4 documents** remontés, réponse en 11,9 s, `citee: true` sur les
extraits effectivement cités.

La différence est qualitative, pas seulement quantitative. Avant l'ancrage, la
réponse listait des titres de directives. Après, elle est opérationnelle et
tirée du référentiel&nbsp;: « garde-corps obligatoire en cas de risque de chute
supérieure à 2 m […] cela découle de l'OTConst [P7] », « trois éléments selon
Suva 33017 [P6] : une lisse haute, une lisse intermédiaire, une plinthe ».

> Le contexte plus fourni allonge la réponse — 7,2 s sans corpus, **11,9 s**
> avec 8 points. Ramené à **5 points filtrés** ensuite : 7,9 s.

#### ⚠️ `ts_rank_cd` classe sur le titre, pas sur le contenu

Constat fait en réduisant le nombre de points de 8 à 5. Le classement récompense
la densité des termes dans le **titre** — et sur « réglementation applicable aux
garde-corps d'échafaudage », les rangs 1 et 4 sont « Gardes-corps de
l'échafaudage » et « Garde-corps » : titres parfaits, mais **ni base légale, ni
explications, ni objet**. Rien à citer.

La substance était aux rangs **6 et 7** : « il doit comporter une lisse haute,
intermédiaire, et une plinthe » (Suva 33017) et « obligatoire si chute > 2 m,
talus > 2 m (pente > 45°), ou près de l'eau » (OTConst). **Couper simplement à 5
supprimait donc exactement les points utiles** — vérifié, la réponse perdait les
deux faits concrets.

La recherche demande donc **14 points** à la base et **écarte ceux qui n'ont ni
base légale, ni explications, ni objet** avant d'en retenir 5. Un point sans
contenu occupe une place dans le contexte sans rien y apporter.

**Mesuré après filtrage** : 7,9 s, cinq points tous porteurs d'une base légale,
**tous les cinq cités** par le modèle, et la réponse conserve les deux faits.
Plus rapide *et* meilleure que la version à 8 points non filtrés.

> Un échec de recherche est **journalisé** : sans la migration 050 la RPC
> n'existe pas, et l'assistant répondrait sans corpus — silencieusement.

### OFF-01 — une photo prise hors ligne n'est plus perdue (2026-08-30)

Toute la machinerie existait : un magasin IndexedDB `pending_photos`, une boucle
de synchronisation qui téléverse au retour du réseau, un compteur d'éléments en
attente. **Rien n'y écrivait jamais** — `savePendingPhoto()` n'avait aucun
appelant. `use-photo-upload` téléversait en direct ; sans réseau, l'appel
échouait, l'inspecteur voyait « Erreur lors de l'upload » et la photo
n'existait nulle part.

Le contraste rendait la chose plus nette encore : les **réponses** de la
checklist, elles, avaient bien leur repli. Un inspecteur qui perdait le réseau
gardait son constat écrit et perdait la preuve photographique — sur un document
de sécurité, l'inverse de ce qu'on veut.

#### Ce qui rend le repli possible : le chemin est déterministe

Le chemin de stockage est connu **avant** l'envoi —
`<chantier>/<visite>/<réponse>/<fichier>` — et `offline/sync.ts` le reconstruit
à l'identique. On peut donc enregistrer **dès la prise de vue l'URL définitive**
dans `reponses.photos` : elle ne résout pas encore, elle deviendra valide au
retour du réseau.

> ⚠️ **Les deux constructions de chemin doivent rester d'accord.** Le champ
> `reponse_key` de `PendingPhoto` était documenté comme
> `visite_id:point_controle_id`, alors que `use-photo-upload` utilise un
> identifiant simple — celui de la réponse si elle existe, du point de contrôle
> sinon. Le commentaire est corrigé : c'est le troisième segment du chemin, ni
> plus ni moins. S'ils divergent, la photo est montée ailleurs que là où l'URL
> enregistrée la cherche.

#### L'état porte l'URL définitive, l'affichage passe par un aperçu local

C'est le point délicat : `photos` sert **à la fois** à l'affichage et à
l'écriture en base. Une `blob:` locale écrite en base serait morte au
rechargement — le même piège que les URL signées, traité par
`canoniserUrlsStockage()`.

L'état porte donc l'URL canonique ; un dictionnaire séparé associe à chacune son
aperçu `blob:`, et `resoudreApercu(url)` tranche à l'affichage. Les `blob:` sont
révoquées au démontage.

Le repli se déclenche sur `navigator.onLine === false` **et** sur un échec
d'envoi alors que le navigateur se croyait en ligne — réseau instable, ce qui
est la norme sur un chantier.

#### Deux effets de bord traités

- **Suppression** d'une photo encore en attente : le fichier est retiré
  d'IndexedDB, sans quoi la synchronisation le monterait pour une réponse qui ne
  le référence plus.
- **Analyse IA** masquée tant qu'une photo est en attente : la route serveur
  télécharge l'image, une photo non montée n'existe pas pour elle.
- Un badge « N en attente d'envoi » apparaît au-dessus de la grille.

#### Vérification

Aucune visite en cours en production, et je n'en ai pas créé une pour un test.
Les **deux invariants** dont dépend tout le correctif ont été éprouvés dans le
navigateur, sur la vraie base IndexedDB :

| | |
|---|---|
| chemin de l'envoi = chemin reconstruit par la synchro | **identique** |
| `extractStoragePath` sur l'URL canonique | rend exactement ce chemin |
| aller-retour IndexedDB | écrit, relu, **octets du JPEG intacts** |
| aperçu `blob:` | créé |
| suppression | magasin vide après |

> Reste à éprouver en conditions réelles : couper le réseau, prendre une photo,
> le rétablir, vérifier qu'elle arrive. C'est le premier geste à faire avec le
> compte inspecteur.

### Rattachement des profils à l'entreprise (2026-08-28)

Les 3 profils de production avaient `entreprise_id = null` alors que l'entreprise FWN existait. Conséquences :
- `create-user` échouait systématiquement sur `if (!profile.entreprise_id)` — d'où l'**absence totale** de journaux `create_user` dans `audit_logs`, et le fait que les comptes existants avaient été créés via `/register` (donc en rôle « invité »).
- Le durcissement du cloisonnement ci-dessus aurait rendu `update-user` et `delete-user` inopérants.

Tous rattachés à FWN. ⚠️ L'`UPDATE` direct est **refusé par le trigger** `enforce_role_immutability` (« La modification de l'entreprise n'est pas autorisée ») : il faut passer par `set role service_role;`, l'exemption prévue par le trigger et déjà utilisée par les routes API côté serveur.

### Incident 502 — buffers proxy Nginx (2026-08-28)

**Symptôme** : 502 Bad Gateway pour les utilisateurs **connectés** uniquement. Un `curl` sans cookie répondait 200, le navigateur avec session tombait en 502 — d'où un diagnostic initial trompeur (« le site répond »).

**Cause** : aucune directive `proxy_buffer_*` n'était définie dans `/etc/nginx/sites-available/securionis`. Nginx utilisait donc les valeurs par défaut (4k/8k), insuffisantes pour les en-têtes de Next.js combinés aux cookies de session Supabase (JWT volumineux) :

```
upstream sent too big header while reading response header from upstream
```

**Correctif** appliqué dans les deux blocs `location /` (sauvegarde `.bak-AAAAMMJJ-HHMMSS` créée avant) :

```nginx
proxy_buffer_size 32k;
proxy_buffers 8 32k;
proxy_busy_buffers_size 64k;
```

Puis `nginx -t` et `systemctl reload nginx` (rechargement sans coupure).

**À savoir** :
- L'incident était **antérieur** au déploiement de l'audit v4 (première erreur à 00:21, déploiement à 00:56) — la corrélation temporelle était trompeuse.
- Après un `reload`, les anciens workers terminent leurs requêtes en cours avec l'**ancienne** configuration : quelques erreurs peuvent encore apparaître dans les secondes qui suivent, sans signifier que le correctif a échoué. Vérifier en générant du trafic authentifié puis en relisant l'horodatage de la dernière erreur.
- Symptôme voisin possible si les en-têtes grossissent encore : augmenter à 64k.

---

### Plans PE / EXE et onglets du chantier (2026-08-28)

**Objectif** : marquer un document de chantier comme *plan d'enquête publique* (PE) ou *plan d'exécution* (EXE), le versionner, et préparer leur comparaison.

**Base de données** (migration 041, table `documents`, appliquée) :
- `plan_type` text nullable, CHECK `'PE' | 'EXE' | NULL`
- `plan_version` integer nullable, CHECK `> 0`
- `parent_version_id` uuid nullable → `documents(id) ON DELETE SET NULL`, avec une garde anti-auto-référence
- index partiel `idx_documents_plan_type (chantier_id, plan_type) WHERE plan_type IS NOT NULL`

Aucune policy RLS à ajouter : les policies de `documents` (migration 022) portent sur la ligne entière et couvrent donc ces colonnes — écriture pour l'inspecteur assigné au chantier ou l'administrateur.

**Interface** (`src/components/chantier/document-manager.tsx`) :
- Menu `more_vert` par document : « Marquer comme plan PE / EXE » et « Retirer le marquage » (ce dernier seulement si le document est marqué).
- Le choix ouvre un champ « Numéro de version » pré-rempli avec la prochaine version libre du type (max + 1).
- `parent_version_id` est calculé côté client : dernier document du **même type** dont la version est inférieure. Pas de trigger DB.
- Badge `PE V{n}` (vert #2E7D32) / `EXE V{n}` (orange #E67E22) à côté du nom, plus deux bandeaux en tête de section : « Plan PE de référence » et « Plan EXE V{n} », qui suivent la version la plus élevée de chaque type.

**Onglets** (`src/components/chantier/chantier-tabs.tsx`) : la page chantier n'avait pas de navigation — Documents, Visites, Destinataires et NC étaient des sections empilées. Les sections Documents et Visites sont désormais le contenu des deux premiers onglets, `Comparaison` s'ajoute en troisième (`plan-comparaison.tsx`, écran « Bientôt disponible »). Informations, Destinataires, bandeau « NC corrigées » et Non-conformités restent hors onglets, à leur place.

Les panneaux inactifs sont rendus avec l'attribut `hidden` plutôt que démontés : l'état des composants clients survit au changement d'onglet.

> Deux pièges CSS rencontrés et corrigés lors de la vérification navigateur :
> - `overflow-x-auto` seul fait passer l'axe **Y** en `auto` ; combiné au `-mb-px` des onglets (1 px de débordement), il affichait une barre de défilement verticale parasite. D'où le `overflow-y-hidden`.
> - La ligne d'actions d'un document accueille désormais 4 boutons et débordait de l'écran en 375 px : `flex-wrap` est obligatoire.

⚠️ **Suppression d'un document** : `handleDelete` efface le fichier de stockage sans vérifier qu'aucun autre document ne référence la même `fichier_url`. Comportement préexistant, à garder en tête si des documents venaient à partager un fichier.

### Comparaison des plans PE / EXE (2026-08-28)

Page `/chantiers/[id]/comparaison` (`src/app/(dashboard)/chantiers/[id]/comparaison/page.tsx` + `src/components/chantier/comparaison-plans.tsx`). L'onglet « Comparaison » de la page chantier y renvoie.

**Dépendances ajoutées** : `openseadragon` (visualiseur) et `pdfjs-dist` (rendu des PDF). Toutes deux embarquent leurs types ; aucune vulnérabilité npm ajoutée.

**Pourquoi pdf.js** : OpenSeadragon n'affiche que des sources image, or **tous les plans de production sont des PDF**. `construireSource()` rend donc la page demandée dans un canvas, la convertit en blob et passe l'URL blob à OpenSeadragon (`tileSource: { type: "image", url }`). Les images (JPEG/PNG) sont passées directement. Tout autre format déclenche un message explicite.

**Superposition sans désynchronisation possible** : un **seul** viewer OpenSeadragon contenant deux `TiledImage`, chacune posée avec `width: 1` dans les coordonnées monde. Le zoom et la position sont donc partagés par construction — il n'y a aucun code de synchronisation entre deux viewers à maintenir.
- Superposition : les deux images à l'origine, celle du dessus reçoit l'opacité du curseur.
- Côte à côte (« Split view ») : l'image du dessus est déplacée en `x = 1.05`, les deux à 100 % (le curseur d'opacité est alors désactivé, et le dit).
- « Inverser les calques » : `world.setItemIndex()` échange l'ordre ; le libellé du curseur suit (« Opacité du plan PE / EXE »).

**PDF multi-pages** : `nbPages` est lu au rendu ; un sélecteur de page apparaît par plan dès qu'il y a plus d'une page (les dossiers réels font une douzaine de pages). Changer de page reconstruit la source de ce plan.

**Mémoire** : chaque rendu PDF crée une URL blob, révoquée au démontage de l'effet ; la tâche de chargement pdf.js est détruite via `tache.destroy()` (c'est `PDFDocumentLoadingTask` qui porte `destroy()`, pas `PDFDocumentProxy`). Le rendu vise `LARGEUR_RENDU_PDF` = 2400 px de large, plafonné à une échelle de 4.

**Worker pdf.js** : `GlobalWorkerOptions.workerSrc` est résolu par `new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url)` — pas de fichier vendu dans `public/`, et compatible avec la CSP (`worker-src 'self' blob:`).

> Pièges rencontrés :
> - OpenSeadragon zoome au **simple clic** par défaut. Insupportable pour un outil où l'on désigne des points : `gestureSettingsMouse/Touch: { clickToZoom: false }`, le double-clic et la molette suffisent.
> - `requestFullscreen()` peut être refusé (`TypeError: Permissions check failed` dans certains navigateurs embarqués). Le refus est désormais rattrapé et affiché, sinon le bouton paraît simplement inerte. La `Permissions-Policy` de l'app ne bloque pas `fullscreen`.

#### Réglage des opacités, recalage et compteur (2026-08-28)

**Deux opacités indépendantes** (`opacitePE`, `opaciteEXE`, défaut 100 / 50) plutôt qu'une seule valeur sur le calque du dessus : les préréglages demandés (« PE 75 % / EXE 25 % ») supposent que les deux calques soient réglables. Conséquence à connaître : le fond du visualiseur est passé en `bg-gray-100`. Sur l'ancien fond sombre, un plan à 50 % virait au gris sale au lieu de s'estomper.

Le panneau fournit la lecture en direct (« Plan PE : x % — Plan EXE : y % »), des boutons −/+ au pas de 5 % bornés à [0, 100], « Reset » (50/50), « Basculer » (alterne PE seul ↔ EXE seul) et cinq pastilles de préréglage qui s'activent quand les valeurs correspondent. En vue côte à côte, tout ce panneau est désactivé et le dit — les deux plans y sont à 100 %.

**Le cadenas ne synchronise rien** : la synchronisation est structurelle (un seul viewer), rien ne peut dériver. Le bouton sert au **recalage** de deux plans qui ne se superposent pas exactement :
- verrouillé (défaut) : le glissement déplace la vue, les deux plans ensemble ;
- déverrouillé : le gestionnaire `canvas-drag` met `event.preventDefaultAction = true` et déplace le seul calque du dessus (`deltaPointsFromPixels` puis `setPosition`). Le décalage est mémorisé dans `decalageRef` pendant le glissement, puis commité en état sur `canvas-drag-end` — sans quoi `appliquerCalques()` le remettrait à zéro au prochain changement d'opacité. Un bouton de recentrage apparaît dès qu'un décalage existe.

Le cadenas est désactivé en vue côte à côte. Le décalage s'applique toujours au calque du dessus : inverser les calques transfère donc le décalage à l'autre plan.

> Les gestionnaires OpenSeadragon sont enregistrés **une seule fois**, à l'initialisation du viewer : ils lisent les réglages courants via `etatRef` (miroir de `synchro`, `split`, `inverse`), jamais via la fermeture, qui serait figée sur le premier rendu.

**Compteur de différences** : simple entier de session (`+` et remise à zéro visible à partir de 1), affiché en haut à droite de la barre d'outils. Aucune détection automatique, aucune persistance en base.

#### Annotations sur la comparaison (2026-08-28)

**Deux tables** (migration 042, appliquée) :
- `comparaisons` — la « session de comparaison » : le couple `(chantier, document PE, page PE, document EXE, page EXE)`, sous contrainte d'unicité. Elle n'existait pas ; les annotations avaient besoin d'un ancrage stable pour réapparaître au bon endroit. Elle est créée à la volée au premier chargement d'un couple de plans (select puis insert, avec reprise sur conflit si un autre onglet a gagné la course).
- `comparaison_annotations` — `type`, `x`, `y`, `width`, `height`, `color`, `commentaire`, `created_by`, contraintes CHECK sur `type` et `color`.

RLS calquée sur celle des documents : lecture et écriture pour l'inspecteur assigné au chantier ou l'administrateur, via une jointure sur `comparaisons`. La suppression suit le même périmètre (et non « administrateur seulement » comme pour les documents) : le bouton de suppression est par annotation, il doit fonctionner pour celui qui annote.

**Coordonnées en unités monde OpenSeadragon** (le plan PE fait 1 de large, origine à son coin supérieur gauche), et non en pixels. C'est ce qui rend le repositionnement exact au rechargement, quels que soient le zoom, la taille de l'écran et la résolution des plans.

**Rendu** : une seule couche SVG superposée au visualiseur, dont le groupe porte `translate(...) scale(...)` recalculé sur les événements `update-viewport` et `resize`. Les traits utilisent `vector-effect="non-scaling-stroke"` pour rester lisibles à tout zoom ; les pastilles de numéro et la poignée de redimensionnement sont dimensionnées en `1 / échelle` pour garder une taille constante à l'écran.

**Interactions** :
- outil de dessin actif → `setMouseNavEnabled(false)`, la couche capte les pointeurs ; outil « Main » → la couche est en `pointer-events: none`, seules les formes restent cliquables pour être sélectionnées et déplacées ;
- le déplacement et le redimensionnement passent par un aperçu local, commité en base au relâchement ;
- les formes de type `rect` utilisent `fill="transparent"` et non `fill="none"` : sans cela, l'intérieur ne reçoit aucun événement et la forme n'est attrapable que par son trait ;
- la flèche conserve une largeur/hauteur **signée** (le delta depuis son origine), les autres formes sont normalisées en positif.

> Piège React rencontré : après création d'une étiquette de texte, `setTimeout(..., 0)` pour focaliser son champ de commentaire ne fonctionne pas — la ligne n'est pas encore rendue. Il faut passer par un état (`idAFocaliser`) et un `useEffect`, qui s'exécute après la mise à jour du DOM.

**Export** : bouton « Exporter les annotations » → fichier JSON contenant l'horodatage, le chantier, la session, les deux plans avec version et page, le repère de coordonnées et la liste numérotée des annotations.

#### Non-conformité créée depuis une annotation (2026-08-28)

Bouton « Créer une NC » sur chaque annotation de la comparaison → modale pré-remplie → NC dans la liste du chantier et dans le compteur du tableau de bord, page de détail dédiée.

**Le modèle de NC a dû évoluer** (migration 043). Jusque-là, `ecarts.reponse_id` était **NOT NULL** : toute NC dérivait d'une réponse de checklist dans une visite. Une NC née d'une annotation de plan n'a ni visite ni réponse. La colonne est donc devenue nullable, sous contrainte `ecarts_origine_check` (`reponse_id IS NOT NULL OR type = 'ecart_plan'`), afin qu'une NC sans réponse soit forcément une NC de plan.

> Audit des consommateurs, fait avant la migration : le rapport de visite (`rapport/page.tsx`) et le PDF filtrent par identifiants de réponses connus — les NC de plan en sont correctement exclues ; le tableau de bord tolérait déjà l'absence de correspondance et les range sous « Sans thème » ; l'export XLSX les traite génériquement. Aucun code n'a eu à changer.

Colonnes ajoutées à `ecarts` : `titre`, `type` (`'ecart_plan'`), `priorite` (`haute` / `moyenne` / `basse`) et `numero`, un entier d'identité qui donne enfin un numéro lisible aux NC (« NC #79 ») — les 77 NC existantes ont été numérotées par ordre de création.

**`comparaison_nc_links`** relie une annotation à sa NC et porte `capture_url`. Les plans comparés ne sont pas dupliqués sur la NC : on remonte `nc_id → annotation_id → comparaison_id → documents + pages`.

**Le bleu n'est pas stocké.** L'annotation liée à une NC s'affiche en bleu et porte le badge « NC #n », mais sa couleur en base reste celle de la gravité : l'état « liée » se déduit du lien. Ajouter `'blue'` à la contrainte de couleur aurait écrasé l'information de gravité.

**Capture de la zone annotée** : le canevas OpenSeadragon est découpé autour de la boîte de l'annotation, avec marge, et le contour de la forme y est retracé (la couche SVG des annotations n'est pas dans ce canevas). Le visualiseur est passé en `crossOriginPolicy: "Anonymous"` pour que le canevas reste exportable.

> **Bucket** : la capture PNG part dans **`visite-photos`**, avec le chantier en première composante du chemin (`<chantierId>/comparaisons/<uuid>.png`) pour rester dans le périmètre de la policy de suppression du bucket. C'était à l'origine une contrainte — `rapports` n'acceptait alors que les PDF — devenue un choix : une image reste à sa place dans le bucket d'images.

**Page de détail d'une NC** : `/chantiers/[id]/nc/[ncId]` — elle n'existait pas, les NC n'étaient qu'une liste. Section « Plan comparé » avec les versions PE/EXE, la capture et un lien « Voir la comparaison » qui recharge le même couple via les paramètres `?pe=&exe=` lus par la page de comparaison.

### Branding BTP-UP (2026-08-28)

Le pied de page passe de « FWN - Securionis » à **BTP-UP**, partout où la marque est affichée :

| Fichier | Emplacement |
|---|---|
| `src/app/(dashboard)/layout.tsx` | pied de page des pages connectées |
| `src/app/(auth)/layout.tsx` | pied de page de la page de connexion |
| `src/app/api/docs/manual/route.ts` | page de garde et pied du manuel Word |
| `src/app/(dashboard)/admin/entreprise/page.tsx` | exemple du champ « Nom de l'entreprise » |

Deux occurrences de « FWN » restent volontairement :
- le commentaire de `src/components/pdf/rapport-visite.tsx` (« comme le PDF FWN ») désigne le document dont le gabarit s'inspire, pas la marque affichée ;
- le **nom de l'entreprise en base** (table `entreprises`), auquel les 3 profils sont rattachés. Il alimente la signature des emails et le pied des PDF de visite, et se modifie depuis `/admin/entreprise` — pas dans le code.

#### Export, impression et partage de la comparaison (2026-08-28)

Trois sorties depuis la barre d'outils de la comparaison : un menu **Exporter** (PNG / PDF), un bouton **Imprimer** et un bouton **Partager** par email.

**La capture PNG est composée à la main**, pas prise par `html2canvas` (`src/lib/utils/comparaison-capture.ts`). Deux raisons de fond :
- **Tailwind v4 écrit toute sa palette en `oklch()`**, que html2canvas 1.4.1 ne sait pas analyser — il lève « Attempting to parse an unsupported color function ». Le conteneur du visualiseur porte `bg-gray-100` : la capture échouerait dès le premier appel.
- La vue n'est de toute façon que **deux éléments superposés** — le canevas d'OpenSeadragon (les deux plans avec leurs opacités) et la couche SVG des annotations. Les recomposer directement donne la **résolution native** du canevas (2× sur écran HiDPI) là où html2canvas rendrait au mieux à la résolution CSS.

La couche SVG est rasterisée en la sérialisant vers une URL blob chargée dans un `<img>`. Elle est étirée en CSS et **n'a donc aucune dimension intrinsèque** : sans `width`, `height` et `viewBox` explicites posés sur le clone, un `<img>` ne sait pas à quelle taille la rendre. Une pile de polices générique est imposée sur le clone, les polices de la page n'étant pas chargées dans un SVG rendu par `<img>`.

Le canevas d'OpenSeadragon est **transparent** là où aucun plan ne couvre : le fond est peint en blanc avant tout dessin, sans quoi l'image exportée serait illisible. Avant chaque capture, l'annotation sélectionnée est désélectionnée puis on attend deux `requestAnimationFrame` — les poignées de redimensionnement ne doivent pas figurer dans l'export.

**Rapport PDF** : `POST /api/comparaisons/[id]/pdf` reçoit **uniquement l'image** ; les annotations sont **relues en base** côté serveur, jamais reprises du corps de la requête. Trois pages (`src/components/pdf/rapport-comparaison.tsx`) : page de garde, vue de la comparaison **en A4 paysage** (les plans sont larges), puis tableau des annotations, total, date de génération et signature.

> La hauteur du cadre d'image est fixée **en points** (470). Avec `flexGrow: 1`, react-pdf avertit « Node of type IMAGE can't wrap between pages and it's bigger than available page height » : une image ne peut pas se couper entre deux pages et la hauteur du conteneur n'est pas résolue avant sa mise en page.

**Impression** (`src/lib/utils/comparaison-impression.ts`) : un `<iframe srcdoc>` masqué, puis `contentWindow.print()`. Le nettoyage (retrait de l'iframe, révocation de l'URL blob) attend `afterprint`, avec un filet à 120 s pour les navigateurs qui ne l'émettent pas. Vérifié : `about:srcdoc` n'est pas bloqué par la CSP `frame-src 'self'`.

Le document imprimé tient sur **une page A4 paysage** (en-tête + capture), plus une seconde page pour le tableau des annotations quand il y en a.

> ⚠️ **La capture doit être bornée sur ses deux dimensions.** La première version utilisait `img { width: 100%; height: auto }` : sur les 277 mm de large utiles et un ratio de capture 944/844, l'image réclame **248 mm de haut** pour 190 disponibles. Résultat imprimé : page 1 quasi vide (l'image ne tient pas sous le titre), image coupée entre les pages 2 et 3. `max-width: 100%` **et** `max-height` en millimètres.
>
> Valeur de rupture mesurée avec Chrome (`--headless --print-to-pdf`, en-têtes navigateur activés) : à **176 mm** la capture bascule sur une seconde page. La constante est fixée à **168 mm**, soit 8 mm de sécurité.
>
> `print-color-adjust: exact` est indispensable : sans lui les navigateurs suppriment les aplats à l'impression et les pastilles de couleur disparaissent.

Les en-têtes et pieds de page du navigateur (date, URL, numéro de page) ne peuvent pas être désactivés depuis la page — c'est un réglage de la boîte d'impression. Le message de statut le rappelle à l'utilisateur.

**Partage par email** : `POST /api/comparaisons/[id]/email` reprend le chemin de `documents/email` — capture PNG en pièce jointe, lien `?pe=&exe=` vers la même vue, garde-fous habituels (email valide, pas de CRLF, message ≤ 2000 caractères, `escapeHtml`), journal `send_comparaison_email`.

**Contrôles côté serveur communs aux deux routes** (`src/lib/utils/comparaison-rapport.ts`) : capture ≤ 20 Mo et **signature PNG vérifiée** (le type MIME annoncé par le navigateur ne suffit pas), `canAccessChantier()` en plus de la RLS, limites du plan (`canGeneratePdf`, `canSendEmail`) et rate limiting (10/h chacune).

Les libellés français des types et des couleurs d'annotation sont sortis dans `src/lib/utils/comparaison-libelles.ts` : le rapport PDF est généré côté serveur et **ne peut pas importer** `comparaison-annotations.tsx`, qui porte `"use client"`. La couche d'annotations consomme désormais ce module ; sa surface publique (`OUTILS`, `COULEURS`, `HEX_COULEURS`, `CouleurAnnotation`) est inchangée.

> **Aucune migration** : la fonctionnalité ne fait que lire `comparaisons`, `comparaison_annotations` et `comparaison_nc_links`, et écrire une ligne d'`audit_logs`.

#### Types de fichiers acceptés par le bucket `rapports` (2026-08-28)

Le durcissement de juillet (audit v3) avait restreint `rapports` à `application/pdf`. Or l'application autorise pdf, doc, docx, xls, xlsx, jpg, jpeg et png (`ALLOWED_MIME_TYPES` dans `file-validation.ts`) et écrit **tous** ces fichiers dans ce bucket. Conséquences, passées inaperçues pendant six semaines :

- documents de chantier (`document-manager.tsx`) : seuls les PDF passaient, tout le reste était rejeté en 400 — ce qui explique que les 24 documents en base soient tous des PDF ;
- base documentaire (`admin/documents`) : images rejetées ;
- **logo d'entreprise** (`admin/entreprise`) : cassé depuis juillet, et d'autant plus difficile à voir que le `catch` y remplace le message réel par un « Erreur lors de l'upload du logo » générique.

Migration 044 : le bucket accepte désormais exactement les sept types de la whitelist applicative. Le contrôle autoritaire reste la configuration du bucket ; il n'est pas relâché au-delà de ce que le code valide déjà (extension, type MIME, et magic bytes via `validateFileSignature`).

> Vérifié par un envoi réel : un PNG déposé sur le chemin de `document-manager` répond 200 là où il répondait 400.

### Détection automatique des différences — OpenCV.js (2026-08-28)

Bouton « Détecter les différences » dans la barre d'outils de la comparaison.
Pipeline : chargement des deux plans → niveaux de gris → CLAHE → alignement ORB
+ RANSAC → différence absolue → seuillage → morphologie → contours →
classification → filtrage du bruit.

**Trois modules**, tous côté client :
- `src/lib/opencv.ts` — chargement paresseux, mémorisé, réarmé après échec ; typage TypeScript de la surface utilisée (la bibliothèque n'en fournit aucun).
- `src/lib/plan-preprocessing.ts` — `convertToGrayscale`, `resizeToSameDimensions`, `alignPlans`, `normalizeBrightness`, plus `libererTout()` pour les blocs `finally`.
- `src/lib/plan-diff-detection.ts` — `detectStructuralDiffs`, `classifyDiff`, `filterNoise`, et le pipeline `analyserPlans()`.

**Aucune migration.** Le résultat n'est pas persisté : c'est une analyse de session.

#### Le CDN est impossible, et la copie locale ne suffisait pas

`script-src 'self'` interdit `docs.opencv.org` ; l'autoriser reviendrait à
exécuter du code tiers sur une page qui porte la session Supabase. La
bibliothèque est donc **servie localement** depuis `/vendor/opencv`, préparée
par `public/vendor/opencv/preparer.mjs` (script reproductible, empreintes
vérifiées). Voir `public/vendor/opencv/LISEZ-MOI.md`.

Trois obstacles ont été levés :

1. **Le binaire WebAssembly était embarqué en `data:` URI** et Emscripten le
   récupère par `fetch()` — bloqué par `connect-src`, contrairement à ce que
   laisse croire le garde `!isDataURI(...)` d'une autre branche du code. Il est
   extrait dans `opencv_js.wasm` et servi comme un fichier. Effet secondaire :
   le JavaScript passe de 9,8 Mo à 217 Ko, le total de 9,8 à 7,4 Mo.
2. **Le middleware redirigeait `.wasm` vers `/login`** : l'extension manquait au
   `matcher` de `src/middleware.ts`. Le binaire n'aurait jamais pu se charger.
3. **Embind fabrique ses fonctions à partir de chaînes.** Deux sites
   (`createNamedFunction`, `makeDynCaller`) ont été remplacés par leurs
   équivalents sans évaluation — ce que fait Emscripten avec
   `-sDYNAMIC_EXECUTION=0`. Le troisième, `craftInvokerFunction` appelé via
   `new_(Function, …)`, est la fabrique d'invocateurs elle-même : irréductible.
   D'où `'unsafe-eval'` **sur la seule route de comparaison** (`next.config.ts`).

> ⚠️ Les deux règles d'en-têtes de `next.config.ts` doivent rester **mutuellement
> exclusives** : deux en-têtes CSP sur une même page s'appliquent en
> **intersection**, ce qui rendrait la politique permissive inopérante. La règle
> stricte porte donc une négation dans son motif.

#### Le piège qui a coûté le plus cher : le module OpenCV est un *thenable*

Emscripten donne une méthode `then` au module. `resolve(cv)` — ou un simple
`return cv` depuis une fonction `async`, ce qui revient au même — déclenche la
procédure de résolution des promesses, qui appelle `cv.then(resolve, …)`,
lequel rappelle avec le module. **Adoption infinie : boucle de micro-tâches,
onglet figé à 100 % de CPU, sans erreur, sans recouvrement, sans trace.** Le
symptôme ne ressemble en rien à sa cause.

`chargerOpenCv()` renvoie donc `Promise<void>` ; le module se récupère par
`opencv()`, accesseur synchrone. Ce n'est pas cosmétique.

#### Réglages et garde-fous

| Constante | Valeur | Raison |
|---|---|---|
| `LARGEUR_ANALYSE` | 1600 px | au-delà, la finesse gagnée ne paie pas le temps |
| `NB_POINTS_ORB` | 3000 | mesuré à 175 ms ; l'appariement n'est pas le goulot |
| `SEUIL_DIFFERENCE` | 45 | seuil fixe plutôt qu'Otsu, qui amplifierait le bruit sur une page presque blanche |
| `AIRE_MINIMALE_PX` | 40 | garde-fou de **coût** : mesurer l'encre de dizaines de milliers de contours parasites fige l'onglet |
| `DISCORDANCE_MAX` | 0,06 | au-delà, les plans ne représentent pas la même chose |
| `SEUIL_BRUIT_DETECTION` | 0,0005 | la valeur par défaut de `filterNoise` (0,01) vaut un carré de 150 px de côté, plus gros que la plupart des différences réelles |

**La discordance résiduelle est le seul garde-fou fiable.** ORB trouve assez de
correspondances fortuites entre deux pages d'un même dossier — même cartouche,
même cadre, mêmes hachures — pour produire une homographie d'apparence
plausible. Seule la part de surface qui diffère après recalage distingue « deux
versions du même plan » de « deux plans différents ».

Mesures sur les plans de production : plans identiques **0 %**, Villa D contre
Villa C **27 %** (basculé en « Détection impossible », ce qui est correct).

> ⚠️ **Le seuil de 6 % n'a pas pu être validé sur un vrai couple PE/EXE d'un
> même plan** : la base n'en contient aucun, les quatre documents marqués étant
> des dossiers de villas distinctes. À réévaluer dès qu'un couple réel existe.

**Performance** : environ 400 ms par analyse une fois OpenCV chargé (mesuré
362 ms et 379 ms sur les plans de production, à 1600 px). Le premier appel
ajoute le téléchargement de 7,4 Mo. Le pipeline rend la main au navigateur
entre chaque étape (`respirer()`), sinon l'indicateur « Analyse en cours… »
n'est jamais peint.

> Les zones détectées ne sont **pas encore dessinées** sur le visualiseur : le
> résultat se limite au compte et à sa répartition. Les coordonnées sont
> renvoyées en pixels dans le repère de l'image d'analyse, avec ses dimensions,
> ce qui suffira à les convertir en unités monde OpenSeadragon.

### Détection avancée et panneau des différences (2026-08-28)

Le détecteur de base (`detectStructuralDiffs`) reste exporté ; le pipeline
utilise désormais `detectStructuralDiffsAdvanced`, plus sélectif.

**Ce que la version avancée ajoute** :
- **Filtre bilatéral** avant tout : il atténue le grain de numérisation sans émousser les traits, contrairement à un flou gaussien qui les diluerait.
- **Carte de dissimilarité SSIM** au lieu de la seule différence absolue. OpenCV ne fournit pas le SSIM : il est calculé selon la formule de Wang et al. par convolutions gaussiennes (moyennes, variances, covariance), puis ramené en `(1 − SSIM) / 2` sur 8 bits. Il voit ce qu'`absdiff` manque — un trait déplacé, un aplat de densité différente.
- **Seuillage adaptatif** pour les masques d'encre, robuste à un éclairage inégal.
- **`SimpleBlobDetector`** en appoint : la présence d'un blob compact dans une zone renforce sa confiance.
- **Confiance de 0 à 1** par zone, moyenne pondérée de quatre indices concordants : dissimilarité (0,45), contraste d'encre entre les deux plans (0,30), blob (0,15), surface (0,10).

> `cv.SimpleBlobDetector_Params` existe mais **n'a pas de constructeur
> accessible** depuis JavaScript. Le seul chemin est
> `new cv.SimpleBlobDetector()` puis `getParams()` / `setParams()`.

> Pour ajouter une constante à une matrice, `convertTo(dst, type, alpha, beta)`
> calcule `alpha·x + beta` sans allouer de matrice de remplissage. Une première
> version passait par `cv.Mat.ones(...)` à chaque terme du SSIM : autant de
> matrices jamais libérées, à chaque analyse.

**`matchStructuralElements(contours1, contours2)`** apparie les contours des
deux plans (coût mêlant distance des centres, écart d'aire et `matchShapes`) et
qualifie chaque correspondance : `deplace`, `redimensionne`, `ajoute`,
`supprime`, `identique`. Un élément à la fois déplacé et redimensionné est
classé selon le changement dominant.

**`estimateScale(img1, img2)`** compare les distances entre paires de points
appariés et en prend la **médiane** — insensible aux appariements erronés,
nombreux sur des plans aux motifs répétitifs. Une échelle dérivée de
l'homographie mêlerait échelle, rotation et perspective.

#### Panneau latéral

`src/components/chantier/panneau-differences.tsx` : tableau #, Type, Confiance,
Surface, Aperçu, Action. Triable par type, confiance et surface ; filtrable par
confiance minimale (curseur 0–100 %). **Le numéro est figé sur l'ordre d'origine**
(confiance décroissante) pour rester stable quand l'utilisateur change le tri.

Les **aperçus** sont des vignettes « avant / après » côte à côte, découpées dans
les images *effectivement comparées* — en niveaux de gris, après normalisation
et recalage — et non dans les plans d'origine : ce que voit l'utilisateur est ce
qu'a vu l'algorithme. Plafonnées à 60 vignettes.

Le panneau se place à droite du visualiseur à partir de `lg`, en dessous sinon.
Il est **hors de `zoneRef`** : sans cela, la capture PNG (`comparaison-capture.ts`)
risquerait de composer le mauvais canevas.

#### « Ajouter une annotation »

Le bouton crée une annotation `rect` sur la vue. Conversion des coordonnées :
les zones sont en **pixels dans le repère de l'image d'analyse**, les annotations
en **unités monde OpenSeadragon** où le plan PE fait 1 de large — on divise donc
**les deux axes par la largeur**, l'échelle étant isotrope.

> **Pas de bleu.** La spécification demandait vert / rouge / jaune / bleu, mais
> la contrainte `comparaison_annotations.color` (migration 042) n'accepte que
> `red`, `orange`, `green` et `yellow`, et le bleu y est déjà réservé — non
> stocké — à l'état « rattachée à une NC ». Ajout → vert, suppression → rouge,
> modification → jaune.

#### Indicateur de progression

Cinq étapes rapportées par `onEtape` (`LIBELLES_ETAPE`) : analyse de l'image 1/2,
2/2, alignement, détection, classification. Chaque étape rend la main au
navigateur avant d'entamer son travail, sinon l'étiquette n'est jamais peinte.

#### Ce qui reste à valider

La sélectivité de la version avancée **n'a pas pu être éprouvée sur un vrai
couple PE/EXE d'un même plan** : la base n'en contient aucun. Vérifié en
revanche que deux plans identiques donnent 0 différence, et que deux villas
distinctes (85,6 % de la page en écart) basculent en « Détection impossible ».
Le panneau, le tri, le filtre et la création d'annotation ont été éprouvés en
desserrant temporairement `DISCORDANCE_MAX`, puis le garde-fou a été rétabli et
revérifié.

### Calque des écarts sur le visualiseur (2026-08-28)

`src/components/chantier/diff-overlay.tsx` (calque + légende) et
`controles-ecarts.tsx` (barre de contrôle).

**Même principe que la couche d'annotations** : un SVG en coordonnées monde
OpenSeadragon dont le groupe porte le `transform` du viewport, recalculé sur
`update-viewport` et `resize`. Le zoom et le déplacement sont donc suivis **par
construction** — aucun rectangle n'est recalculé individuellement.

Le SVG est `pointer-events: none`, seuls les rectangles captent le pointeur : le
calque ne bloque ni le déplacement de la vue, ni la couche d'annotations posée
au-dessus. Quand un outil de dessin est actif, cette dernière capte les
pointeurs et le calque cesse d'être cliquable — c'est le comportement voulu.

**Code couleur** (partagé par le calque, le panneau et les vignettes, via
`HEX_TYPE`) : vert `#2E7D32` ajouté, rouge `#B41E1E` supprimé, jaune `#F59E0B`
modifié, bleu `#002855` déplacé. Opacité 30 % par défaut, 60 % au survol.

**Le quatrième type, `moved`, est produit par recherche de motif.** Une zone
classée « modifiée » voit son gabarit du plan PE recherché dans son voisinage
sur le plan EXE (`matchTemplate`, `TM_CCOEFF_NORMED`) : une corrélation forte à
une position **décalée** signifie que l'élément n'a pas changé, il a bougé.
`absdiff` et le SSIM en sont incapables — ils voient du tracé qui apparaît ici
et disparaît là. Plafonné à 40 recherches par analyse.

> **Le bleu n'existe pas en base.** La contrainte
> `comparaison_annotations.color` n'accepte que red, orange, green et yellow, et
> le bleu y est réservé — non stocké — à l'état « rattachée à une NC ». Une
> annotation issue d'un écart `moved` est donc **orange**, alors que le calque
> l'affiche en bleu. C'est le seul endroit où les deux palettes divergent.

**Un seul seuil de confiance** gouverne le calque et le panneau. Deux curseurs
indépendants finiraient par se contredire et l'utilisateur ne saurait plus lequel
commande ce qu'il voit — l'état est donc remonté dans `ComparaisonPlans`.

**L'infobulle est en `position: fixed`**, pas dans le SVG : une infobulle en
coordonnées monde grossirait avec le zoom.

**« Tout accepter »** crée une annotation par écart *affiché* (donc filtré), en
série et sous confirmation. **« Tout rejeter »** écarte le résultat de la
détection sans rien supprimer : les annotations déjà créées sont des données de
l'utilisateur et restent en place.

> Vérifié : masquage, opacité, filtres par type et par confiance, clic
> ouvrant le panneau sur la bonne ligne, survol à 60 % avec infobulle (type,
> confiance, surface, position), acceptation en masse et rejet. Le type
> `moved` n'a en revanche **pas pu être observé sur les plans de production** —
> aucune paire n'y présente d'élément simplement déplacé.

### Rapport de comparaison automatique (2026-08-28)

Bouton « Générer le rapport de comparaison » dans la ligne de résultat de la
détection, puis une modale : format **PDF ou DOCX**, et envoi facultatif aux
destinataires du chantier.

**Route** : `POST /api/comparaisons/[id]/rapport-auto`. Elle reçoit du navigateur
la **carte des écarts** (capture de la vue, calque compris), les **miniatures**
des deux plans entiers et la **liste des écarts en JSON** — la détection tourne
côté client, le serveur ne peut pas la refaire. Tout le reste — chantier,
annotations, non-conformités, historique, entreprise, destinataires — est relu
en base, donc autoritatif. Les écarts reçus sont typés et **bornés** avant
d'entrer dans le document ; ils ne servent qu'à composer un fichier, jamais à
écrire en base.

**Six pages** : garde (logo ou nom de marque en repli, plans comparés, chargé de
sécurité) · résumé exécutif (répartition par priorité, NC créées, confiance
moyenne) · carte des écarts en A4 paysage avec légende · liste détaillée en
paysage (N°, type, confiance, surface, position, priorité, recommandation, NC) ·
annexes (miniatures PE et EXE) · annotations manuelles, historique et signature.

**Priorité et recommandation** : `src/lib/utils/priorite-sst.ts`.

> ⚠️ **Ce n'est pas une analyse SST**, et le rapport le dit en page de garde. Rien
> ne « comprend » le plan : la détection est géométrique. La priorité est une
> **règle déterministe** — la confiance domine, la surface pèse, et un élément
> présent au PE mais absent à l'EXE gagne un cran, puisque c'est le cas où une
> disposition a pu disparaître. Elle sert à ordonner les vérifications, pas à
> conclure. Sur un document de sécurité, présenter cela comme une expertise
> serait trompeur.

**Après génération** : le fichier est déposé dans le bucket `rapports`, inscrit
dans les **documents du chantier** (catégorie « autre »), journalisé en
`audit_logs` sous `generate_comparaison_report`, et envoyé aux destinataires si
la case est cochée. L'« historique des rapports » demandé, c'est cette entrée
dans les documents du chantier — il n'existe pas de table dédiée et en créer une
aurait doublonné.

Un échec de classement ou d'envoi **ne fait pas échouer la génération** : le
fichier est renvoyé quand même, l'avertissement voyageant dans l'en-tête
`X-Rapport-Avertissement`.

**DOCX** (`src/lib/comparaison/rapport-auto-docx.ts`) : mêmes données d'entrée
que le PDF, un seul chargement côté route alimente les deux formats pour
qu'aucun ne dérive de l'autre. La dépendance `docx` était déjà présente pour le
manuel utilisateur.

> La capture (`comparaison-capture.ts`) rasterise désormais **toutes** les
> couches SVG de la zone, dans l'ordre du DOM, et non plus la seule couche
> d'annotations : sans cela le calque des écarts serait absent de la carte — et
> l'était aussi des exports PNG, PDF et de l'impression.

### Détection sur la vue recalée (2026-08-28)

Éprouvé sur le chantier **Orllati**, premier de la base à porter de vraies
paires PE/EXE (16 plans de chaque). Trois constats y ont fait évoluer la chaîne.

#### Le bug : déformation anisotrope

`resizeToSameDimensions` forçait la seconde image aux dimensions de la première.
Mesuré sur Orllati : plan PE au rapport **1,000** (page carrée), plan EXE au
rapport **1,415** (A-série paysage), soit **41 % d'étirement vertical**. La
déformation détruit les descripteurs ORB, RANSAC en tire une homographie
dégénérée qui écrase le plan en 5 pixels (facteurs 0,003 / 0,004).

Corrigé : mise à l'échelle par le facteur le plus contraignant, puis centrage
sur fond blanc. Le bug était invisible tant qu'on comparait un document à
lui-même.

#### La limite : les dossiers PE et EXE ne sont pas le même dessin

Deux échecs de nature différente sur Orllati :

- **Emprises différentes** — PE bâtiment A seul contre EXE bâtiments A+B, même
  échelle 1:100. 498 correspondances, homographie toujours dégénérée
  (0,238 / 0,186) : la moitié du plan EXE est un autre bâtiment qui ressemble au
  premier, les appariements sont majoritairement faux.
- **Échelles différentes** — PE 1:100 contre EXE 1:50, même emprise.
  L'alignement **réussit** (613 correspondances, facteurs 1,531 / 1,529,
  isotropes à 0,2 % près), mais **33 % de discordance sur 100 % de
  recouvrement** : à ces échelles, l'épaisseur des traits, la taille des textes
  et le niveau de détail diffèrent intrinsèquement. Le masque de recouvrement
  n'y change rien — il n'y a pas de bordure à exclure.

> La comparaison pixel à pixel suppose **deux versions du même dessin**. Un
> dossier PE et un dossier EXE sont deux jeux de dessins distincts.

#### La réponse : comparer ce que l'utilisateur a superposé

`analyserVue()` rend les deux calques séparément — on éteint l'un, on lit le
canevas du visualiseur, on éteint l'autre — donc **dans le même cadre**, à la
position, à l'échelle et au cadrage que l'utilisateur leur a donnés. Aucun
recalage n'est calculé : il fait le recalage, l'algorithme fait la différence.

Le bouton propose désormais **deux modes** explicites, parce qu'ils ne
conviennent pas aux mêmes plans :

| Mode | Pipeline | Pour |
|---|---|---|
| Sur la vue recalée | `analyserVue` | plans de formats ou d'échelles différents |
| Avec recalage automatique | `analyserPlans` → `alignPlans` | deux versions d'un même dessin |

**Le garde-fou de discordance devient un avertissement** en mode vue :
l'utilisateur a affirmé que ces plans se correspondent en les superposant.
Le refus ne subsiste qu'au-delà de `DISCORDANCE_REFUS` (60 %).

#### Réglage manuel de l'échelle du calque

Cadenas ouvert, la barre d'outils propose l'échelle du calque du dessus
(25 %–400 %, pas de 1 %). Indispensable pour poser un 1:50 sur un 1:100 :
le glissement ne fait que translater.

> Le redimensionnement est **recentré sur le centre de la vue**. `setWidth`
> conserve le coin supérieur gauche : sans recentrage, ce qu'on regarde
> s'échappe du cadre à chaque cran.

`estimateScale` est branchée sur ce mode et mesure l'**échelle résiduelle**
entre les deux calques — la seule information qui dise si le recalage manuel
est à la bonne taille. Vérifié : calque réglé à 60 %, mesure indépendante à
**0,631**.

#### Repère explicite

`ResultatAnalyse.repere` porte l'origine et le pas vers les unités monde
OpenSeadragon, au lieu de supposer que le plan PE fait 1 de large. Le calque et
les annotations créées se placent correctement quel que soit le cadre analysé.
Vérifié au pixel : rectangle détecté et annotation créée à (440, 1459, 106×21)
tous les deux.

#### Paliers d'`alignPlans`

Le traitement dépend du **nombre de correspondances trouvées** (et non du
sous-ensemble retenu pour l'homographie, plafonné à 400) :

| Correspondances | Comportement |
|---|---|
| < 30 | refus — `raison: "Plans trop différents"` |
| 30 à 100 | homographie et transformation, `echelle: null` |
| > 100 | + estimation de l'échelle, tirée des mêmes appariements |

L'image est **toujours** renvoyée : en échec, une copie non transformée du plan
2. Le motif du refus remonte jusqu'à l'écran — « Plans trop différents »
n'appelle pas la même vérification qu'une transformation aberrante.

#### Diagnostic d'un échec de détection (2026-08-28)

Le bandeau d'erreur porte la **cause** entre parenthèses, à la suite du message
générique imposé par la spécification. D'où une règle de lecture utile :

> **Un message sans parenthèse ne peut pas être un refus raisonné.** Les deux
> modes fournissent toujours un motif quand ils renoncent — « Plans trop
> différents », « la transformation replie le plan hors du cadre », « les deux
> plans diffèrent sur une part trop importante de leur surface ». Un message nu
> signale donc une **exception**, pas une incompatibilité de plans.

Les points de panne de la capture lèvent une erreur nommée plutôt que de
renvoyer `null` en silence — dont le cas où OpenSeadragon retombe sur son rendu
HTML, sans canevas, quand le navigateur refuse WebGL **et** le canevas 2D : la
comparaison est alors impossible.

**Ce que les deux modes partagent** est court : `chargerOpenCv()`. Quand les
deux échouent de la même façon, c'est là qu'il faut regarder d'abord.

> Signalé en usage réel sur une paire qui fonctionne pourtant en local
> (15 différences, échelle résiduelle 0,9). Trois pistes écartées par la
> mesure : le SSIM tient jusqu'à 4,6 Mpx sans saturer le tas WebAssembly
> (56 → 174 ms), `opencv.js` et `opencv_js.wasm` répondent 200 avec le bon type
> MIME en production, et le Service Worker n'intercepte pas `/vendor` — ses
> motifs ne couvrent ni `.js` ni `.wasm`.

### Exclusion des cartouches (2026-08-29)

Le contenu d'un cartouche — bureau, date, indice, numéro de plan — **diffère
systématiquement** entre un dossier d'enquête et un dossier d'exécution. Le
comparer produit des écarts à forte confiance qui n'en sont pas.

`detecterCartouches()` (`plan-preprocessing.ts`) en repère les emprises. Un
cartouche réunit trois conditions :

1. c'est un **quadrilatère convexe** — un cadre dessiné ;
2. il **accoste un bord** de la feuille (à 4 % près) ;
3. il occupe une part **intermédiaire** de la page, entre 0,8 % et 30 % — ni un
   détail du dessin, ni le cadre entier.

Le bâtiment ne produit presque jamais les trois à la fois.

> `RETR_LIST` et non `RETR_EXTERNAL` : le cartouche est imbriqué dans le cadre
> de la feuille, donc jamais un contour de premier niveau. Une fermeture
> morphologique précède la recherche, sans quoi un cadre interrompu par du texte
> n'est jamais vu comme un quadrilatère par `approxPolyDP`.

Les emprises des **deux** plans sont écartées : si l'un des deux porte un
cartouche à cet endroit, la comparaison n'y a pas de sens. Les rectangles qui se
recouvrent sont fusionnés — un cadre est souvent détecté deux fois, trait
intérieur et trait extérieur.

**Les zones écartées sont hachurées en gris sur le calque** et annoncées dans la
légende ; la case « Ignorer les cartouches » du menu de détection, cochée par
défaut, les rétablit. Ce n'est pas cosmétique : sur un document de sécurité,
exclure à tort revient à **masquer un écart réel**, et une exclusion invisible ou
non débrayable serait invérifiable.

> ⚠️ **Heuristique non éprouvée sur les plans de production.** Le visualiseur a
> refusé de se charger dans le navigateur d'automatisation au moment de la
> vérification ; aucun cartouche n'a donc été observé réellement détecté. Deux
> risques connus : un cartouche **non encadré** passe au travers, et une grande
> façade ou coupe plaquée au bord peut être **exclue à tort**. À confronter aux
> hachures dès le premier usage réel.

Alternative sans heuristique, quand la certitude prime : cadrer la vue sur le
bâtiment avant de lancer la détection. En mode « vue recalée », ce qui est hors
écran est hors analyse.

### Recoloration des calques (2026-08-29)

Superposer deux plans opaques revient à regarder le second à travers une page
blanche : à 50 % d'opacité, le plan du dessous est délavé et le trait du dessus
l'est autant, et rien ne dit à quel dossier appartient une ligne donnée.

Un sélecteur dans la barre d'outils propose trois lectures :

| Mode | Effet |
|---|---|
| Naturel (défaut) | les plans tels qu'ils sont dessinés |
| Une couleur par plan | PE en vert, EXE en orange, fond transparent |
| PE coloré, EXE gris | fait ressortir l'enquête publique sur l'exécution |

`teinterPlan()` recolore et **rend le fond transparent** : l'opacité de chaque
pixel est prise sur l'encre (1 − luminance), si bien qu'un trait noir devient
opaque, une trame grise translucide, et le blanc de la feuille disparaît. Seuls
les traits se superposent alors, et deux couleurs distinctes disent au premier
coup d'œil de quel dossier vient chaque ligne.

> ⚠️ **Les teintes doivent rester sombres.** `masqueMurs()` ne retient que les
> pixels sous 150 en niveaux de gris ; le vert et l'orange de l'interface
> (#2E7D32, #E67E22) pèsent 93 et **147**. Le second passerait tout juste, ses
> bords adoucis pas du tout. Les variantes retenues — #1B5E20, #A64B00,
> #4B5563 — pèsent 67, 94 et 84.

#### La détection analyse toujours les plans naturels

Même sombre, une teinte **ne peut qu'éclaircir** : le pixel composé sur blanc
vaut `luminance × encre + original`, donc toujours ≥ l'original. Les bords
adoucis d'un trait passent au-dessus du seuil d'encre et le mur maigrit.

Mesuré sur les plans de production, Rez contre Niveau 01 :

| | différences détectées |
|---|---|
| plans naturels | **10** |
| une couleur par plan | 3 |
| PE coloré, EXE gris | 4 |

Une aide à la lecture ne peut pas coûter six écarts sur un document de sécurité.
`capturerCalques()` repose donc les sources d'origine le temps de la capture,
puis rétablit la teinte — la géométrie posée par l'utilisateur (position,
échelle, rotation) étant rejouée à l'identique depuis l'état React.

> ⚠️ **`world.removeAll()` remet le cadrage à zéro.** OpenSeadragon revient à la
> vue d'ensemble dès que le monde se vide, puis se redimensionne sur le nouveau
> contenu. Vérifié dans le navigateur : un centre à (0,31 ; 0,42) et un zoom de
> 4 reviennent à (0,5 ; 0,5) et 0,78. `poserCalques()` relève donc le cadrage
> avant de vider et le repose une fois les deux calques ajoutés — vérifié
> restitué au chiffre près.

Les plans recolorés sont mémorisés par URL d'origine et par couleur : la
recoloration coûte un décodage et un balayage de tous les pixels. Le cache est
révoqué en même temps que les sources.

### Rotation du calque au recalage (2026-08-29)

Deux dessins du même ouvrage ne sont pas toujours orientés pareil : un plan
d'exécution est couramment tourné pour tenir sur sa feuille, ou pour mettre le
nord dans un coin. La translation et l'échelle ne rattrapent pas cela, et comme
la détection compare les calques **tels qu'ils sont superposés**, une
orientation fausse rend tout le bâtiment discordant.

Verrou ouvert, la barre d'outils propose donc la rotation du calque du dessus à
côté de son échelle : curseur sur le tour complet (−180° à +180°), boutons au
dixième de degré — c'est à cette finesse que deux murs finissent par se
superposer — et deux boutons de quart de tour, le cas courant, qu'on n'atteint
pas en traînant un curseur de 96 pixels.

> Contrairement à `setWidth`, **`setRotation` n'a besoin d'aucun recentrage** :
> il pivote autour du centre des bornes non tournées de l'image, qui ne bouge
> pas. Vérifié dans le navigateur — `getBoundsNoRotate().getCenter()` reste à
> l'identique avant et après rotation, le rendu change bien (signature de pixels
> 6 923 796 → 7 084 694 avec le dessinateur WebGL) et revient exactement à sa
> valeur d'origine à 0°.

L'ordre d'application compte : largeur, puis position, puis rotation — le pivot
se calcule sur des bornes qui dépendent des deux premières. La rotation est
remise à zéro en vue côte à côte et par le bouton de recentrage.

Rien à changer côté détection : `capturerCalques()` lit le canevas du
visualiseur, où la rotation est déjà appliquée.

### La comparaison porte sur les murs (2026-08-29)

Signalé en usage réel, capture à l'appui : les différences remontées portaient
sur la **garniture** des plans — blocs de légende, cartouches, textes — et un
seul grand rectangle orange couvrait toute la superposition sans désigner la
moindre modification.

Deux causes distinctes, deux corrections.

#### 1. Comparer les murs, pas le dessin

Ce que l'utilisateur regarde entre deux versions d'un plan, c'est **si les murs
coïncident**. Cotes, textes, axes, trames, contenu des cartouches et garniture
de la feuille changent d'un dossier d'enquête à un dossier d'exécution sans que
l'ouvrage ait bougé d'un centimètre.

`masqueMurs()` (`plan-preprocessing.ts`) les isole. Ce qui distingue un mur du
reste n'est ni sa forme ni sa position mais son **épaisseur** : une ouverture
morphologique ne conserve que ce qui contient entièrement son noyau, donc efface
tout trait plus fin que lui. Aucune heuristique de position n'est nécessaire —
la garniture disparaît parce qu'elle est fine, pas parce qu'on aurait deviné où
elle se trouve. C'est structurellement plus solide que l'exclusion des
cartouches, qui reste en place et la complète.

**Le noyau est mesuré sur le dessin, jamais fixé d'avance.** L'épaisseur d'un
mur en pixels dépend de l'échelle, du format de la feuille et de la résolution
d'analyse — 8 px sur un plan rendu à 1600 px, 4 px sur le même plan vu au
travers du visualiseur avec un calque réduit. Des ouvertures successives font
tomber les traits par ordre d'épaisseur : le dernier noyau qui laisse encore
1 % de l'encre donne l'épaisseur du trait le plus épais, et le seuil est pris à
`FRACTION_MUR` (0,45) de cette valeur, pour garder aussi les cloisons.

> ⚠️ **Le même noyau doit s'appliquer aux deux plans** (`isolerMurs()`).
> Mesuré sur les plans de production : 9 px pour le dossier PE, 6 px pour
> l'EXE. Calibrés séparément, le plan le plus érodé perd ses cloisons, qui
> ressortent toutes comme des murs supprimés. Le plus petit des deux s'impose.

La comparaison devient une soustraction, chaque masque étant dilaté de
`TOLERANCE_MURS_PX` (4 px) avant : un recalage manuel ne pose jamais deux traits
au pixel près. Un mur du PE sans vis-à-vis → **supprimé** ; un mur de l'EXE sans
vis-à-vis → **ajouté** ; un mur supprimé dont le motif se retrouve à moins de
`RAYON_RECHERCHE_MAX` → **déplacé**, et la trace d'arrivée est retirée, sinon un
déplacement compterait double.

Le menu « Détecter les différences » propose **Les murs** (défaut) et **Tout le
dessin**, et la ligne de résultat rappelle lequel a servi.

#### 2. Le grand rectangle qui ne désignait rien

Quand le recalage est légèrement faux, le liseré laissé le long de chaque trait
finit par se souder en **un** contour qui enveloppe tout le dessin. Trois
garde-fous, dans `examinerZone()` :

| Règle | Seuil | Ce qu'elle écarte |
|---|---|---|
| aire du **contour** / page | > 8 % | l'enveloppe soudée sur tout le plan |
| aire de la **boîte** / page | > 25 % | ce qui, dessiné en rectangle, ne montre plus rien |
| pixels de différence / aire du contour | < 10 % | l'enveloppe tendue entre deux résidus lointains |

> ⚠️ **Les deux premiers tests portent sur l'aire du contour, pas sur celle de
> sa boîte.** Un mur en diagonale — et les bâtiments de ce projet sont
> pentagonaux — a une boîte presque vide : le juger sur sa boîte reviendrait à
> écarter systématiquement les murs obliques. Vérifié sur les plans réels : un
> mur oblique du Rez, écarté par la première version de la règle, est
> correctement retenu et classé « déplacé » par la seconde.

Une zone écartée pour cette raison est **comptée et annoncée** (`zonesEcartees`,
badge orange dans la ligne de résultat, phrase dans l'avertissement). Sans quoi
« 0 différence » se lirait « les plans coïncident » là où c'est le recalage qui
est à reprendre.

#### 3. Un piège de `matchTemplate` corrigé au passage

La boîte d'un mur ne contient **que** le mur : une image uniforme.
`TM_CCOEFF_NORMED` divise par l'écart-type du gabarit, nul dans ce cas, d'où un
score `NaN` — et `NaN < seuil` valant faux, **n'importe quelle position passait
pour une correspondance parfaite**. D'où des « déplacés » vers des murs sans
rapport. Le gabarit déborde désormais de `MARGE_GABARIT` (6 px) pour porter du
contexte, l'écart-type est vérifié avant l'appel, et `maxVal` doit être fini.
La fenêtre de recherche est en outre plafonnée à `RAYON_RECHERCHE_MAX` (120 px) :
sans plafond, un plan n'étant fait que de segments parallèles de même épaisseur,
la corrélation trouve toujours un sosie à l'autre bout de la page.

#### Vérification

Menée sur les **plans de production** du chantier Orllati (Villeneuve 1441-1442,
bâtiment A), rendus par pdf.js comme le fait l'application, puis passés dans les
modules réels.

| Cas | Murs | Tout le dessin |
|---|---|---|
| Rez comparé à lui-même | **0** différence | 0 différence |
| Rez contre Niveau 01, même bâtiment et même échelle | **10** différences localisées, 36 ms | 45 différences, 243 ms |

Le masque de murs a été rendu en superposition sur les deux plans réels et
inspecté : il suit les murs et **n'attrape ni le cartouche, ni les blocs de
texte, ni les cotes, ni le mobilier, ni les lignes de site**. Sur un jeu
synthétique où la vérité est connue (une cloison déplacée, un mur ajouté,
garniture entièrement différente), le mode murs rend exactement les 3
différences réelles et **aucune** dans la garniture, là où le mode dessin en
rend 12 dont 9 dans la garniture.

> Limite connue : les murs d'enveloppe dessinés en trait clair ou hachuré ne
> sont pas des traits pleins et n'entrent donc pas dans le masque. Le mode
> « Tout le dessin » reste disponible pour ces cas.

### La détection échouait selon la façon d'arriver sur la page (2026-09-01)

Signalé en usage réel, capture à l'appui : « Détection impossible […]
(OpenCV.js n'a pas fini de s'initialiser dans le temps imparti. Rechargez la
page, puis réessayez.) » — après deux minutes d'attente, sur une paire de plans
correctement superposée.

#### ⚠️ La CSP est portée par le document, pas par l'URL

C'est toute la cause. `next.config.ts` n'accorde `'unsafe-eval'` — donc le droit
de compiler du WebAssembly — qu'à la route `/chantiers/:id/comparaison`. Mais un
en-tête de réponse ne s'applique qu'au **document** qu'il accompagne : arriver
sur cette page par une navigation client-side de Next.js (`<Link>`) ne change ni
le document ni sa politique. La page vit alors sous la CSP **stricte** de la
page de départ, où `WebAssembly.instantiate()` est refusé.

Mesuré en production, sur le chemin réel de l'utilisateur :

| Arrivée sur `/chantiers/<id>/comparaison` | Document effectif | WebAssembly |
|---|---|---|
| liste → chantier → onglet Comparaison → bouton | `/chantiers` | **refusé** |
| chargement direct ou rechargement (F5) | la page elle-même | autorisé |

D'où l'intermittence : la fonctionnalité marchait quand on rechargeait la page
(ce que faisaient les vérifications de développement), et jamais quand on y
arrivait normalement. Les trois rapports de comparaison présents en base ont été
produits les jours où la page avait été rechargée.

Le message d'erreur, lui, était exact et trompeur à la fois : le runtime
**n'avait effectivement pas fini** de s'initialiser. Emscripten appelle
`abort()` dans une promesse interne, `cv.Mat` n'apparaît jamais, et le chargeur
ne rendait la main qu'au bout de son délai de 120 s.

#### `'wasm-unsafe-eval'` ne suffit pas — mesuré

La directive dédiée à WebAssembly aurait permis d'assouplir la CSP globale sans
rouvrir `eval()`. Elle ne suffit pas ici, et l'échec est sournois :

| `script-src` | `cv.Mat` apparaît | bibliothèque utilisable |
|---|---|---|
| `'self' 'unsafe-inline'` | jamais | non |
| `+ 'wasm-unsafe-eval'` | oui, en 52 ms | **non** — « Cannot construct Mat due to unbound types: i » |
| `+ 'unsafe-eval'` | oui, en 52 ms | oui |

Embind fabrique ses fonctions liées à partir de chaînes (`craftInvokerFunction`,
via `new_(Function, …)` — que le contrôle « zéro `new Function(` » du script de
préparation ne voit pas, la construction n'étant pas littérale). Sous
`'wasm-unsafe-eval'`, le module démarre, `cv.Mat` **devient une fonction**, et
tout appel échoue. Corollaire : `typeof cv.Mat === "function"` n'est pas une
preuve que la bibliothèque est utilisable.

#### Le correctif

- **Les liens vers la comparaison sont des `<a>`, jamais des `<Link>`** —
  `plan-comparaison.tsx` (onglet du chantier) et la page de détail d'une NC
  (« Voir la comparaison »). Un lien ordinaire charge un document neuf, servi
  avec sa propre politique.
- **Filet au montage** : la page vérifie qu'elle peut compiler du WebAssembly
  et, sinon, se recharge **une seule fois** (garde en `sessionStorage`, pour
  qu'un échec d'une autre nature ne fasse pas boucler). Il a lieu au montage et
  pas plus tard : recharger après coup coûterait à l'utilisateur son recalage —
  position, échelle et rotation des calques.
- **`wasmCompilable()`** dans `src/lib/opencv.ts` : huit octets d'en-tête WASM
  compilés dans un `try`. **0,5 ms** au lieu de 120 s, et la cause est nommée.
  Le chargeur refuse tout de suite, et la détection affiche un message qui dit
  le geste à faire au lieu d'inviter à vérifier l'étage des plans.
- **`Module.onAbort`** est désormais branché : tout abandon fatal du runtime
  (mémoire, binaire illisible, politique de sécurité) remonte sa cause au lieu
  de se manifester par l'expiration du délai.
- **Cache des fichiers vendorisés** : `/vendor/opencv/*` passe en
  `max-age=2592000`. Servis en `max-age=0`, les 7,5 Mo (2,4 Mo compressés)
  repartaient du serveur à **chaque** chargement de la page — et le correctif
  rend ces chargements plus fréquents. ⚠️ Une mise à jour d'OpenCV impose donc
  de renommer le dossier.

> Vérifié : en-têtes conformes sur le build de production (cache sur les deux
> fichiers, `'unsafe-eval'` sur la seule route de comparaison, un seul en-tête
> CSP), `tsc` et `npm run build` verts. **Reste à éprouver en production** : le
> chemin complet — chantier → onglet Comparaison → superposition → détection —
> ne peut l'être qu'une fois le correctif déployé.

### Le rapport de comparaison échouait sur la limite de corps de nginx (2026-09-01)

« La génération du rapport a échoué. », sans autre détail, et **aucune trace
dans les journaux de l'application** — parce que la requête ne l'atteignait
jamais.

`/api/comparaisons/<id>/rapport-auto` reçoit en multipart la carte des écarts et
les miniatures des deux plans. Aucune directive `client_max_body_size` n'était
définie dans la configuration nginx du VPS : le **défaut de 1 Mo** s'appliquait,
et nginx répondait 413 devant l'application. Mesuré dans
`/var/log/nginx/error.log` : trois tentatives, **1 404 283 octets** chacune.

```
client intended to send too large body: 1404283 bytes,
request: "POST /api/comparaisons/<id>/rapport-auto HTTP/1.1"
```

> ⚠️ **Un refus du proxy est invisible côté application.** Ni journal, ni
> Sentry, ni compteur : Next.js ne voit pas la requête. Et la réponse de nginx
> étant du HTML, `reponse.json()` échoue côté client, le corps d'erreur est nul,
> et le repli affiche un message générique. Devant un échec sans aucune trace
> applicative, regarder les journaux du proxy **avant** ceux de l'application.

Deux corrections :

- **Infrastructure** : `client_max_body_size 25m;` dans les deux blocs `server`
  de `/etc/nginx/sites-available/securionis` (sauvegarde `.bak-AAAAMMJJ-HHMMSS`,
  `nginx -t` puis `systemctl reload nginx`). La valeur laisse une marge de 18×
  sur l'usage mesuré tout en restant en deçà du plafond applicatif
  (`TAILLE_MAX_CAPTURE` vaut 20 Mo par image, et `rapport-auto` en envoie trois).
- **Code** : `src/lib/utils/erreur-envoi.ts`. Les **trois** routes de la
  comparaison qui reçoivent une image — rapport PDF, envoi par email, rapport
  automatique — partageaient le même repli aveugle. Elles nomment désormais le
  413 (« l'image envoyée est trop volumineuse pour le serveur, dézoomez ») et,
  à défaut, portent le code d'état plutôt qu'un message nu.

Même famille que l'incident des buffers proxy d'août : la panne était dans
nginx, pas dans l'application, et le symptôme désignait l'application.

### Lot 1 de l'audit du 3 septembre 2026 — fermer les brèches

Six corrections issues de l'audit, sans aucune fonctionnalité nouvelle.
Migrations **051 et 052 appliquées en production** le 3 septembre 2026, avant
le déploiement du code — l'ordre est indifférent ici : elles ne font que
restreindre ce que l'ancien code ne réussissait déjà pas, et élargir une
lecture que rien ne consommait encore. Inscrites dans
`supabase_migrations.schema_migrations` sous les versions `20260903100051` et
`20260903100052` (le SQL de référence est dans les fichiers du dépôt).

#### SEC-01 — l'écriture dans le stockage est cloisonnée (migration 051)

La migration 048 avait cloisonné la **lecture** des buckets. Les politiques
d'**écriture** dataient de mars et disaient `bucket_id = '…'`, en double
(« Authenticated users can upload … » à côté de `…_insert`, « … delete own
photos » à côté de `photos_delete`). Tout compte connecté — donc tout compte
créé par `/register` — pouvait déposer un fichier sous n'importe quel chantier,
**remplacer** le PDF d'un rapport d'inspection (UPDATE sans `WITH CHECK`), et
supprimer toutes les photos de visite.

Règle retenue, calquée sur la lecture : **on écrit là où on est rattaché, le
référentiel (`base-documentaire/`, `points-controle/`, `logos/`) appartient à
l'administrateur.** Les UPDATE portent `USING` **et** `WITH CHECK`, sans quoi un
`upsert` déplacerait un objet d'un chantier vers un autre. `rapports_delete`
passe à administrateur seul : plus rien dans l'application n'a besoin qu'un
inspecteur efface un rapport, la suppression de visite passant par le
`service_role`. 11 politiques → 8.

> ⚠️ **Les politiques DELETE du stockage ne s'éprouvent pas en SQL.** Le
> trigger `protect_objects_delete` de Supabase refuse toute suppression
> directe dans `storage.objects` (« Use the Storage API instead »), même pour
> l'administrateur, même pour `postgres`. Elles ne s'exercent que par l'API
> Storage. Corollaire : **une purge d'objets orphelins ne peut pas se faire en
> SQL** — un `delete from storage.objects` est refusé, et l'aurait-il été
> accepté qu'il aurait laissé le fichier physique dans le S3 sous-jacent.

Vérifié en production, transaction annulée : invité INSERT 42501 sur les deux
buckets, UPDATE 0 ligne ; inspecteur rattaché accepté sous `<son chantier>/`
et `chantiers/<son chantier>/docs/`, 42501 ailleurs et sur le référentiel,
0 ligne sur les rapports d'un autre chantier, 42501 sur un UPDATE qui déplace
une photo vers un autre chantier ; administrateur accepté partout.

#### SEC-02 — les secrets ne sont plus dans l'image Docker

Sans `.dockerignore`, `COPY . .` embarquait le `.env` de production dans une
couche de l'image — et c'est ce `.env` copié qui fournissait à `next build`
ses `NEXT_PUBLIC_*`. Nouveau `Dockerfile` en trois étapes (`deps`, `builder`,
`runner`), Node 22, `output: "standalone"` dans `next.config.ts`, utilisateur
`node`, `HEALTHCHECK` sur `/login`. Les valeurs publiques arrivent en `build
args` depuis `docker-compose.yml`, qui les lit dans le `.env` du VPS ; les
secrets ne sont fournis qu'au conteneur en marche, par `env_file`.

> ⚠️ **Une image construite avant ce changement contient encore le `.env`.**
> Reconstruire ne suffit pas : les quatre clés (`SUPABASE_SERVICE_ROLE_KEY`,
> `RESEND_API_KEY`, `ANTHROPIC_API_KEY`, et `STRIPE_SECRET_KEY` s'il est encore
> dans le fichier) sont à **faire tourner** chez leurs fournisseurs, puis
> `docker image prune -a` sur le VPS. Ce sont des gestes de compte, hors du
> code.

La CI perd ses variables Stripe factices et ne fournit plus que les
`NEXT_PUBLIC_*` au build — comme l'image, pour que la CI détecte ce que le
build de production détecterait.

#### INT-02 — les réponses suivent la règle d'accès des visites (migration 052)

`visites` (lecture : inspecteur **ou** rattaché), `reponses` (inspecteur de la
visite **seulement**) et `ecarts` (rattaché seulement) décrivaient trois
périmètres différents. Un second inspecteur rattaché voyait la visite d'un
collègue et **aucune réponse** : page rapport vide, PDF vide, et l'envoi par
email réussissait sans marquer `email_envoye` (refus RLS silencieux). Invisible
tant qu'un seul compte crée tout.

Modèle unique, celui de la 047 : **lecture pour l'inspecteur de la visite ou le
rattaché au chantier, écriture pour le rattaché seulement**, sur `visites`,
`reponses` et `ecarts` d'un seul tenant. `canAccessVisite()` appliquait déjà
cette règle ; la base la contredisait. La route email vérifie désormais le
résultat du marquage. Mesuré en transaction annulée : le rattaché lit **9
réponses** là où il en lisait **0**, met à jour 7 visites (0 avant), 0 réponse
et 0 visite d'un autre chantier.

#### INT-01 — la suppression de visite supprime vraiment, et nettoie

`DELETE /api/visites/[id]` supprimait avec le client de l'utilisateur, or
aucune politique n'autorise un inspecteur à supprimer une visite ou ses
réponses : **0 ligne touchée, succès renvoyé, entrée `delete_visite` au
journal** pour une visite toujours là. Et les photos restaient dans le
stockage : 28 orphelines relevées.

La route vérifie l'autorisation avec le client utilisateur puis supprime par
le `service_role` : écarts des réponses (clé étrangère non cascadée), visite
(réponses en cascade), résultat vérifié par `.select("id")`, puis les photos
listées récursivement sous `<chantier>/<visite>/` et le rapport s'il existe.
Un échec du stockage ne remet pas en cause la suppression — les données sont
parties — mais il est journalisé dans `details.avertissements`.

#### INT-03 — la ligne d'abord, le fichier ensuite

`document-manager`, `use-documents` (base documentaire) et
`point-controle-documents-uploader` effaçaient le fichier **avant** la ligne,
sans vérifier ni l'un ni l'autre. `documents_delete` étant réservée à
l'administrateur et un refus RLS ne levant aucune erreur, un inspecteur
obtenait un document toujours listé dont le fichier n'existait plus. Les trois
suppriment la ligne, vérifient le tableau renvoyé, puis effacent le fichier ;
un refus s'affiche (« réservée à un administrateur »), un fichier non effacé
aussi.

### Le visualiseur de comparaison sur tablette (2026-09-04)

Signalé en usage réel : la fenêtre de manipulation des plans ne tenait pas
dans l'écran d'une tablette et bougeait pendant le recalage des calques.

**Hauteur.** Le visualiseur faisait `65vh` : trop petit en portrait, et en
paysage les barres d'outils repliées sur trois lignes poussaient le plan sous
le bord de l'écran — on recalait un calque qu'on ne voyait qu'à moitié. Il
mesure désormais les barres et prend tout ce qui reste (`HAUTEUR_VUE_MIN_PX`
= 380 px plancher, `MARGE_VUE_PX` = 12 px), remesuré au redimensionnement, au
changement d'orientation (`visualViewport`) et quand les barres se replient
(`ResizeObserver` sur le cadre).

> Les barres sont mesurées par **différence** entre le cadre et la zone du
> visualiseur : la valeur ne dépend pas de la hauteur de la zone, donc
> l'observateur ne boucle pas quand cette hauteur change. Le plein écran natif
> n'existe pas sur iPad Safari (`requestFullscreen` refusé) : ce mode mesuré
> est le seul qui compte sur tablette.

**Fixité.** OpenSeadragon pose `touch-action: none` sur son canevas, mais pas
sur les couches SVG et les étiquettes qui le recouvrent : un doigt qui
commençait son geste dessus faisait défiler la page. La zone entière porte
`touch-none overscroll-contain`, et la couche d'annotations `touch-action:
none` — sans quoi tracer une forme au doigt était pris pour un défilement et
les événements pointeur étaient annulés. Plein écran en `h-dvh`.

> Non éprouvé dans le navigateur d'automatisation (cinquième fois que le
> visualiseur refuse de s'y charger) : `tsc` et ESLint verts, premier usage
> réel sur tablette à confirmer.

### INFRA-01 — le durcissement SSH de juillet n'avait jamais pris effet (2026-09-04)

Trouvé en audit de sécurité, **corrigé et vérifié le jour même**.

La configuration effective du serveur annonçait `permitrootlogin yes` et
`passwordauthentication yes` : le compte `root` était joignable **par mot de
passe, depuis n'importe quelle adresse**, sur une machine qui porte le fichier
d'environnement de production en clair — donc la clé `service_role`, qui
contourne toute la RLS, plus les clés Resend et Anthropic. Trente échecs
d'authentification relevés sur sept jours, depuis au moins cinq adresses : les
balayages tournaient déjà.

#### ⚠️ Un fichier de durcissement numéroté 99 ne sert à rien

C'est tout le mécanisme, et il contredit l'intuition : **sshd retient la
première valeur obtenue, pas la dernière**. Les fichiers de
`/etc/ssh/sshd_config.d/` sont lus dans l'ordre lexical, et le premier qui
fixe une directive la fige.

Preuve mesurée sur ce serveur, avant correctif :

| Fichier | Dit | Effet |
|---|---|---|
| `50-cloud-init.conf` | `PasswordAuthentication yes` | **gagne** |
| `60-cloudimg-settings.conf` | `PasswordAuthentication no` | ignoré |

`sshd -T` répondait bien `yes`. Le `99-hardening.conf` de juillet arrivait donc
**après** le fichier de cloud-init, que cloud-init réécrit à `yes` à chaque
passage : il n'a jamais rien changé, et la vérification de juillet — faite en
relisant le fichier plutôt qu'en interrogeant le démon — a conclu à tort.

> **Seul `sshd -T` fait foi.** Relire un fichier de configuration ne dit rien
> de la configuration effective.

#### Le correctif

`/etc/ssh/sshd_config.d/01-durcissement.conf` — `PermitRootLogin
prohibit-password`, `PasswordAuthentication no`, `KbdInteractiveAuthentication
no`. Le **01** est l'essentiel : il passe devant `50-cloud-init.conf`, qui peut
continuer d'écrire `yes` sans conséquence.

Procédure suivie, à reprendre pour toute modification de sshd : sauvegarde
horodatée de `/etc/ssh`, écriture du fichier, **`sshd -t` avant tout
rechargement** avec retrait automatique du fichier en cas de refus, puis
`systemctl reload` (jamais `restart`, qui coupe le service sous socket
activation).

**Vérifié après application**, et c'est la seule vérification qui compte :

| Contrôle | Résultat |
|---|---|
| `sshd -T` | `prohibit-password` / `no` / `no` |
| nouvelle connexion par clé | **acceptée** |
| connexion forcée par mot de passe | **refusée** — `Permission denied (publickey)` |
| ordre des fichiers | `01-durcissement` lu en premier |

> Le port 22 reste ouvert à toute adresse dans UFW, volontairement : le
> restreindre demanderait une adresse fixe côté administrateur. `fail2ban`
> couvre le bruit de fond, et l'authentification est désormais par clé seule.

### APP-01 et APP-02 — envoi de documents et inscription publique (2026-09-04)

Deux constats de l'audit de sécurité, corrigés et déployés le jour même.
Migration **053 appliquée** après le déploiement du code.

#### APP-01 — la seule route d'email qui ne vérifiait pas le rôle

`/api/documents/email` vérifiait l'authentification et limitait le débit, mais
c'était **la seule des six routes d'email et de PDF à ne pas appeler
`getLimits()`**. Un compte « invité » — donc n'importe qui, l'inscription étant
publique — faisait partir un message depuis le **domaine vérifié**, vers
l'adresse de son choix, avec un objet qu'il rédige et une pièce jointe. Le
message passait SPF et DKIM : support de hameçonnage crédible, et chaque
signalement abîme la réputation d'envoi dont dépendent les rapports.

Deux garde-fous : le rôle est vérifié comme ailleurs, et le débit est compté
**aussi par adresse de destination** (5/h, tous comptes confondus). La limite
par compte ne valait rien — les comptes sont gratuits et sans limite de nombre.

#### APP-02 — l'inscription publique donnait un jeton à un inconnu

Retirés : la page, le lien depuis la connexion, `/register` des chemins publics
du middleware. Mais **cela ne ferme rien** : `supabase.auth.signUp` reste
appelable avec la clé publique (piège n° 51). La fermeture est portée par la
base.

> ⚠️ **GoTrue insère la ligne d'abord, puis applique `app_metadata` par une
> mise à jour.** Ma première version posait la garde en `AFTER INSERT` sur
> `handle_new_user` : elle **bloquait aussi la création par un
> administrateur**, et c'est le test qui l'a montré, pas le raisonnement.
> Mesuré sur un compte créé par l'API d'administration :
>
> | | contenu |
> |---|---|
> | vu par un `AFTER INSERT` | `{"provider":"email","providers":["email"]}` |
> | état final de la ligne | `{"cree_par":"admin","provider":"email",…}` |
>
> D'où un **déclencheur de contrainte `DEFERRABLE INITIALLY DEFERRED`**, qui
> s'exécute à la validation de la transaction et **relit la ligne** au lieu de
> se fier à `NEW`. Corollaire général : toute règle fondée sur `app_metadata`
> doit être différée.

`app_metadata` et non `user_metadata` : le premier n'est modifiable que par le
`service_role`, le second par le titulaire du compte.

**Vérifié en production.** De bout en bout : inscription publique refusée sans
laisser de compte, création par un administrateur acceptée avec profil au rôle
« invité », 3 comptes avant comme après. Puis en SQL, de façon déterministe et
sans dépendre d'un quota, dans une transaction annulée avec `set constraints
all immediate` : sans marqueur **refusé en 42501**, avec marqueur accepté.

> Deux faux négatifs rencontrés en chemin, à connaître pour tout test
> d'inscription : GoTrue rejette `@example.com` **avant** d'atteindre la base
> (« Email address is invalid »), et les essais répétés butent sur sa limite
> d'envoi d'emails (« email rate limit exceeded »). Dans les deux cas le refus
> ne vient pas de la garde et ne prouve rien.

**Complété le 4 septembre 2026** : « Allow new users to sign up » est désormais
**désactivé** dans la console Supabase. L'inscription est donc refusée à deux
niveaux, et le premier répond proprement :

| Niveau | Réponse |
|---|---|
| Supabase Auth | `422 signup_disabled` — « Signups not allowed for this instance » |
| Base (migration 053) | exception à la validation, aucun compte créé |

Le second reste utile : il tient même si le réglage de console venait à être
réactivé, et c'est lui qui distingue une création par un administrateur.

### APP-03 — le second facteur d'authentification (2026-09-04)

Aucun des trois comptes n'en portait, et celui de l'administrateur ouvre tous
les chantiers, toutes les visites, la gestion des utilisateurs et le
référentiel : son mot de passe était la seule protection. Ce n'était pas un
réglage oublié — **l'enrôlement TOTP passe nécessairement par l'application**,
et l'application ne proposait rien. Il a donc fallu le construire.

| Surface | Rôle |
|---|---|
| `/compte/securite` | enrôlement par QR, clé en clair pour la saisie manuelle, confirmation par un premier code, retrait |
| page de connexion | demande du code juste après le mot de passe |
| `/verification` | rattrapage des sessions restées au niveau simple — ouvertes avant l'enrôlement, ou laissées de côté |
| bandeau du layout | invite l'administrateur sans facteur |

> **Invitation, jamais blocage.** Verrouiller l'accès tant que le facteur n'est
> pas posé enfermerait dehors le seul compte capable d'en créer d'autres. Pour
> la même raison, `/verification` laisse passer plutôt que de bloquer si l'état
> est incohérent — un niveau attendu supérieur sans aucun facteur vérifié.

> ⚠️ **Un facteur non confirmé n'a aucun effet** : `enroll` crée un facteur
> « unverified », et seul un premier `verify` réussi l'active. L'enrôlement
> nettoie donc les facteurs non vérifiés restés en plan, sinon Supabase refuse
> le suivant.

> ⚠️ **Prévoir la perte du téléphone** : la reprise en main demande de
> supprimer le facteur en base avec le `service_role`. La page le dit et
> recommande un gestionnaire de mots de passe synchronisé.

Vérifié dans la console : le second facteur TOTP est **activé au niveau du
projet**, sans quoi l'enrôlement échouerait. À envisager ensuite, toujours dans
la console : « Limit duration of AAL1 sessions », qui termine une session non
vérifiée au bout de quinze minutes — sans effet tant qu'aucun facteur n'est
enrôlé.

> ⚠️ **Le parcours d'enrôlement n'a pas été joué de bout en bout** : il demande
> une application d'authentification réelle. À éprouver au premier usage.

### APP-04 — la bibliothèque documentaire par rôle (migration 054)

`base_doc_select` disait `USING (true)` : tout compte connecté lisait les 76
documents du référentiel. Lecture réservée à `inspecteur` et `administrateur`.

| Rôle | Documents lus |
|---|---|
| invité | **0** (76 avant) |
| inspecteur | 76 |
| administrateur | 76 |

Les tables dont dépend la checklist restent lisibles par tous — 487 points de
contrôle, 5 documents de point de contrôle : les restreindre aussi retirerait
toute documentation à un « invité » pendant une visite de démonstration. La
dégradation est silencieuse et sans erreur, la jointure imbriquée renvoyant
simplement moins de lignes.

### INFRA-02 — rotation des clés exposées par les anciennes images (2026-09-04)

Les images Docker construites avant le 3 septembre embarquaient le `.env` de
production. Elles ont été détruites, mais les clés qu'elles portaient restaient
en service : c'est leur **renouvellement** qui ferme la brèche, pas la
destruction des images.

#### Ce que l'enquête a établi avant d'agir

- **Aucun secret n'est jamais passé par le dépôt public.** Le seul fichier
  d'environnement de l'historique est `.env.example`, et ses valeurs sont des
  gabarits depuis le premier commit — vérifié par longueur et par recherche de
  motifs de clés sur tout l'historique.
- **`supabase/.temp/` était suivi** : pas de secret non plus (l'URL du pooler
  ne porte pas de mot de passe, vérifié en analysant la chaîne sans l'afficher),
  mais il publiait les versions exactes de Postgres, GoTrue, PostgREST et
  Storage. Retiré du suivi.
- **La production utilise déjà les clés Supabase modernes** : 46 et 41
  caractères (`sb_publishable_`, `sb_secret_`), là où une clé JWT héritée en
  fait 208. Conséquence heureuse : la rotation se fait **clé par clé**, sans
  toucher au secret JWT, donc **sans invalider une seule session**.

#### ⚠️ Une clé de service fausse ne se voit pas

C'est ce qui rend la vérification indispensable, et non facultative : le
limiteur de débit **et** le journal d'audit **autorisent en cas de panne**
(`checkRateLimit` renvoie `true`, `journaliser` ne lève jamais). Une clé
invalide ne produit donc ni erreur visible, ni page cassée — seulement des
lignes dans les journaux du conteneur, et une application silencieusement sans
limite de débit ni traçabilité.

Le test positif consiste à forcer un appel que **seul** le `service_role` peut
faire, avec la clé réellement chargée par le conteneur :

```bash
docker compose exec -T app node -e '
const k = process.env.SUPABASE_SERVICE_ROLE_KEY;
fetch(process.env.NEXT_PUBLIC_SUPABASE_URL + "/rest/v1/rpc/consommer_quota", {
  method: "POST",
  headers: { apikey: k, Authorization: "Bearer " + k, "Content-Type": "application/json" },
  body: JSON.stringify({ p_cle: "verif-" + Date.now(), p_max: 3, p_fenetre_s: 60 }) })
 .then(r => console.log(r.status));'
```

`consommer_quota` n'est exécutable que par le `service_role` (migration 049) :
un 200 prouve à la fois que la clé est acceptée et qu'elle a les bons droits.

> Ne jamais faire transiter la valeur d'une clé par une conversation, un
> message de commit ou une capture. L'installation se fait par saisie masquée,
> la valeur passant par une variable d'environnement et non par la ligne de
> commande, qui serait visible dans la liste des processus :
>
> ```bash
> read -rs -p "Cle : " K && echo && K="$K" python3 -c 'import os,re,pathlib; p=pathlib.Path(".env"); p.write_text(re.sub(r"^SUPABASE_SERVICE_ROLE_KEY=.*$", "SUPABASE_SERVICE_ROLE_KEY="+os.environ["K"], p.read_text(), flags=re.M))' && unset K && docker compose up -d --force-recreate
> ```
>
> Aucune reconstruction d'image : ce secret est lu à l'exécution, pas au build.

#### Les clés héritées, trouvées en chemin

La clé `service_role` **héritée** était encore active. Elle n'était pas dans les
images — l'application n'utilise que les clés modernes — mais c'est un
identifiant permanent (expiration 2089) qui contourne toute la RLS. Désactivée
le 2026-09-04 à 14:08 UTC.

> ⚠️ **La désactivation ne prend pas effet immédiatement** : mesuré, la clé
> héritée a continué de répondre **200 pendant une dizaine de secondes** après
> le basculement, avant de passer à `401 Legacy API keys are disabled`. Vérifier
> juste après le clic conduit à conclure à tort que rien ne s'est passé — il
> faut réinterroger jusqu'au refus.

Vérifié après coup : clé héritée **401**, clé publiable moderne **200**, appel
`service_role` du serveur **200**, conteneur sain, site en 200.

#### État et reste à faire

**Clos le 4 septembre 2026**, à l'exception de Stripe, invérifiable d'ici.

| Clé | État | Preuve |
|---|---|---|
| Supabase secrète | tournée ; ancienne **révoquée** | appel `service_role` en 200 |
| Supabase héritées | **désactivées** | `401 Legacy API keys are disabled` |
| Resend | tournée, **restreinte à l'envoi** et au domaine `securionis.com` ; ancienne **révoquée** | `401 restricted_api_key` contre `400 API key is invalid` pour une clé fausse |
| Anthropic | tournée, portée à l'espace Default, sans API d'administration ; ancienne **révoquée** | `GET /v1/models` en 200 |
| Stripe | retirée du serveur ; révocation annoncée, **non vérifiable** faute d'accès | — |

> ⚠️ **C'est la révocation qui ferme la brèche, pas le renouvellement.** Tant
> que l'ancienne clé existe, celle qui était embarquée dans les images reste
> valide. Deux fois sur trois pendant cette opération, la révocation annoncée
> n'avait pas eu lieu : la liste de la console faisait toujours apparaître
> l'ancienne clé. **Vérifier la liste, pas la parole** — et vérifier ensuite que
> la clé en service fonctionne toujours, la mauvaise pouvant avoir été
> supprimée.

**Resend : la clé est passée d'un accès complet à un accès d'envoi seul**, et
restreinte au domaine expéditeur. L'application ne fait que `emails.send` —
quatre appels, aucun autre usage de l'API — donc rien de plus ne lui est
nécessaire. Une fuite ne permettrait plus ni de lire les domaines, ni de créer
d'autres clés, ni d'envoyer depuis un autre domaine du compte.

> ⚠️ Le compte Resend porte encore **trois clés en accès complet** —
> `BTP-UP production`, `chantier.securionis.com` et `matrice-eisenhower`, cette
> dernière sans aucune activité depuis onze mois. Elles peuvent appartenir à
> d'autres projets : à trier, mais pas depuis ce dépôt. Une clé pleine et
> dormante depuis presque un an est un identifiant de plus à protéger sans
> contrepartie.

**Anthropic : expiration « Jamais », contre le défaut de 30 jours de la
console.** C'est un arbitrage, pas un oubli. Une clé qui expire est meilleure
en principe, mais la supervision est aveugle (OBS-01, les deux variables Sentry
sont vides) : une expiration silencieuse casserait l'analyse de photos et
l'assistant juridique sans aucune alerte, et se découvrirait par un inspecteur
bloqué sur un chantier. À repasser sur une clé à durée limitée le jour où
Sentry est branché.

Au passage, sur le serveur : `.env` et ses sauvegardes étaient en **644**, donc
lisibles par tout utilisateur local — passés en **600** ; et
`NEXT_PUBLIC_APP_URL` était déclaré deux fois, la première avec une espace en
fin de valeur.

### INFRA-03 — la configuration du serveur est surveillée (2026-09-04)

Rien ne surveillait la configuration du serveur, qui dérive seule : les mises à
jour automatiques et cloud-init peuvent reposer une configuration par défaut à
tout moment. Ce n'est pas théorique — le durcissement SSH de juillet n'avait
jamais pris effet et **la régression est passée inaperçue deux mois**.

`scripts/controle-durcissement.sh`, une unité systemd et sa minuterie
quotidienne. Seize contrôles : connexion SSH (root et mot de passe), pare-feu,
`fail2ban`, droits des fichiers de secrets, santé du conteneur, **absence du
fichier d'environnement dans l'image**, configuration nginx et sa limite de
corps, jours restants du certificat, réponse de la page de connexion. Le script
relève en outre les erreurs applicatives des dernières 24 heures — palliatif
d'OBS-01 tant qu'aucun DSN Sentry n'est configuré.

Alerte par email via Resend, uniquement en cas de dérive ou d'erreur. La
configuration (adresse de destination, domaine) vit dans
`/etc/securionis-controle.conf`, en droits 600 : **le dépôt est public**, aucun
identifiant d'infrastructure n'y figure.

> ⚠️ **Deux pièges rencontrés en l'écrivant, et c'est le test qui les a
> trouvés.** `grep -r` **ne suit pas les liens symboliques**, or
> `sites-enabled` n'en contient que : le contrôle nginx annonçait une dérive
> alors que la directive était bien là. Et la présence d'une valeur se teste
> par sa présence, pas par une égalité avec le mot « definie ». Un contrôle qui
> crie au loup est pire que pas de contrôle.

> Le service sort en **1** quand il détecte une dérive : `SuccessExitStatus=0 1`
> dans l'unité, sans quoi systemd marquerait un échec à chaque dérive et le
> bruit noierait le signal.

**Éprouvé** : les seize contrôles passent, et la **détection** a été vérifiée en
provoquant une dérive réversible — droits d'une sauvegarde passés de 600 à 644,
signalés, sortie en 1, retour à 0 après remise en état. Une exécution réelle par
systemd est passée.

> ⚠️ **La chaîne d'alerte par email n'est pas éprouvée.** Elle demande un envoi
> réel, laissé à l'exploitant : `controle-durcissement.sh --test` en tant que
> root force un envoi même sans dérive. Tant que ce n'est pas fait, la
> détection est prouvée mais pas la notification.

### OBS-01 — la supervision reste partielle, et c'est délibéré

`SENTRY_DSN` et `NEXT_PUBLIC_SENTRY_DSN` sont **vides** en production : aucune
erreur applicative, aucun refus d'accès inattendu, aucune tentative
d'exploitation ne laisse de trace consultée. Le câblage Sentry existe pourtant
et est correct — `sentry.{client,server,edge}.config.ts` s'initialisent dès
qu'un DSN est présent, et `instrumentation.ts` capture les erreurs de Next.js.
Il ne manque que la valeur.

La créer demande un compte Sentry. **Décision du 4 septembre 2026 : reporté**,
au profit du relevé quotidien des erreurs porté par le contrôle ci-dessus.

| | Sentry | Relevé quotidien |
|---|---|---|
| Délai | immédiat | jusqu'à 24 h |
| Contenu | pile d'appels, contexte, regroupement | lignes de journal filtrées |
| Portée | client et serveur | journal du conteneur seul |
| Coût | un compte à créer | rien |

Ce n'est donc plus l'aveuglement complet, mais ce n'est pas Sentry. Le jour où
un DSN existe : le poser dans le `.env` du serveur **et** le passer en `build
arg` (`NEXT_PUBLIC_SENTRY_DSN` est inlinée au build, piège n° 70), puis
reconstruire l'image. C'est aussi ce qui permettra de repasser la clé Anthropic
sur une durée limitée.

## Pièges connus et gotchas

1. **`resource` vs `resource_type`**, **`details` vs `metadata`** dans `audit_logs` : les colonnes s'appellent `resource` (depuis migration 022) et `details`. Tout autre nom fait échouer l'insert — et comme le résultat n'est presque jamais vérifié, la trace disparaît en silence.
2. **Resend ne throw pas** en cas d'erreur — toujours vérifier `result.error`.
3. **Domaine Resend** : utiliser le domaine racine `securionis.com`, pas un sous-domaine.
4. **`next lint` supprimé** dans Next.js 16 — utiliser `npm run lint` (`eslint .`).
5. **Stale closure** dans les handlers React : lire l'état avant de le muter (cf. bug `handlePhotoRemove` dans `checklist-item.tsx`).
6. **Tri non-mutant** : toujours faire `[...array].sort()` jamais `array.sort()` directement sur un state.
7. **Variables `NEXT_PUBLIC_*`** : inlinées par Next.js au build — les getters dans `env.ts` sont des fonctions (pas des constantes) pour préserver ce comportement.
8. **Service Worker cache** : incrémenter `CACHE_VERSION` dans `public/sw.js` pour forcer la mise à jour chez les clients.
9. **Migrations Supabase** : les migrations 001-015 sont hors tracking CLI. Ne pas utiliser `supabase db push` sans vérifier l'état réel de la base distante.
10. **Révoquer `EXECUTE` sur une fonction demande les deux** : les privilèges viennent du pseudo-rôle `PUBLIC` **et** de grants directs que Supabase pose sur `anon` et `authenticated` (`alter default privileges`). Écrire `revoke execute on function … from public, anon, authenticated`, puis `grant` aux rôles nécessaires. `revoke … from public` seul laisse la fonction appelable — constaté sur trois fonctions des migrations 045 à 047, corrigé en 049.
11. **Modifier `profiles.role` ou `profiles.entreprise_id`** exige `set role service_role;` — le trigger `enforce_role_immutability` refuse toute autre origine.
12. **Familles des points de contrôle** : `famille` est renseignée par le trigger `points_controle_famille_trg` (migration 038) si l'appelant ne la fournit pas ; `mots_cles` n'a pas d'équivalent et doit être fourni par l'appelant (`genererMotsCles()`).
13. **Plans PE/EXE** : `plan_type`, `plan_version` et `parent_version_id` sont renseignés uniquement côté application (aucun trigger). Le chaînage `parent_version_id` est calculé au marquage à partir des documents déjà chargés.
14. **pdf.js** : `destroy()` est porté par la tâche de chargement (`getDocument(...)`), pas par le document. Toute URL blob créée pour OpenSeadragon doit être révoquée au démontage.
15. **Annotations de comparaison** : les coordonnées sont en unités monde OpenSeadragon, jamais en pixels. Une forme SVG qui doit être cliquable sur toute sa surface a besoin de `fill="transparent"`, pas `fill="none"`.
16. **Types acceptés par les buckets** : `rapports` accepte PDF, Word, Excel, JPEG et PNG (migration 044) ; `visite-photos` accepte JPEG et PNG. Un type hors liste est rejeté par le stockage avec un **400**, pas par le code — la configuration du bucket reste le contrôle autoritaire.
17. **Une NC sans `reponse_id`** est forcément de type `ecart_plan` (contrainte `ecarts_origine_check`). Tout code qui joint `ecarts` à `reponses` doit tolérer l'absence de correspondance.
18. **Icônes et traduction automatique** : les Material Symbols fonctionnent par **ligature** — le `<span>` contient le mot `arrow_back`, que la police remplace par le dessin. Si le navigateur traduit la page, ce mot devient « flèche_re » et l'icône disparaît au profit du texte. Tout `<span class="material-symbols-outlined">` doit donc porter `translate="no"` (145 occurrences marquées). `lang="fr"` sur `<html>` ne suffit pas : Chrome propose quand même la traduction, précisément parce que les noms d'icônes sont des mots anglais.
19. **Capture de la comparaison** : ne pas rebrancher `html2canvas` — Tailwind v4 émet `oklch()`, qu'il ne sait pas analyser. La capture recompose directement le canevas OpenSeadragon et la couche SVG (`comparaison-capture.ts`). Un SVG étiré en CSS doit recevoir `width`/`height`/`viewBox` avant d'être rasterisé par un `<img>`.
20. **Image dans un PDF react-pdf** : lui donner une hauteur en points, jamais `flexGrow: 1` — une image ne peut pas se couper entre deux pages et le moteur ne résout pas la hauteur du conteneur avant de la mettre en page.
21. **Le module OpenCV.js est un *thenable*** : ne jamais le faire traverser une promesse (`resolve(cv)`, `return cv` dans une fonction `async`). Adoption infinie, onglet figé sans erreur. `chargerOpenCv()` renvoie `Promise<void>`, le module vient de `opencv()`.
22. **Matrices OpenCV** : elles vivent dans le tas WebAssembly, que le ramasse-miettes de JavaScript ignore. Toute `Mat` doit être `delete()`. Utiliser `libererTout()` dans un `finally`.
23. **CSP par route** : deux en-têtes `Content-Security-Policy` sur une même page s'appliquent en **intersection**. Les règles de `next.config.ts` doivent rester mutuellement exclusives, sinon l'exception de la page de comparaison est annulée par la règle stricte.
24. **`SimpleBlobDetector_Params` n'est pas constructible** depuis JavaScript : passer par `new cv.SimpleBlobDetector()` puis `getParams()` / `setParams()`.
25. **Ajouter une constante à une matrice** : `convertTo(dst, type, alpha, beta)` calcule `alpha·x + beta`. Ne pas fabriquer une matrice `ones()` par terme — elles ne seraient pas libérées.
26. **Coordonnées des zones détectées** : en pixels dans le repère de l'image d'analyse. Vers les unités monde OpenSeadragon, diviser **les deux axes par la largeur** (le plan PE fait 1 de large, l'échelle est isotrope).
27. **Palette des écarts vs couleurs d'annotation** : le calque affiche quatre types (dont `moved` en bleu), la base n'accepte que quatre couleurs sans bleu. `moved` devient orange à l'enregistrement. Toute évolution demande une migration de la contrainte `comparaison_annotations.color`.
28. **Les écarts du rapport viennent du navigateur** : la détection est client-side, le serveur ne peut pas la recalculer. Les valeurs reçues sont bornées et typées avant d'entrer dans le document, et ne sont jamais écrites en base.
29. **`resizeToSameDimensions` ne doit jamais déformer** : deux plans du même ouvrage sont couramment mis en page différemment (page carrée contre A-série). Étirer détruit les descripteurs ORB et rend l'alignement impossible. Mise à l'échelle isotrope puis fond blanc.
30. **`setWidth` d'OpenSeadragon conserve le coin supérieur gauche** : tout redimensionnement de calque doit être recentré à la main, sinon la vue s'échappe.
31. **Message de détection sans parenthèse** = exception, jamais un refus raisonné : les deux modes donnent toujours un motif quand ils renoncent. Les deux ne partagent que `chargerOpenCv()`.
32. **Exclusion des cartouches** : heuristique (quadrilatère convexe, accosté au bord, taille intermédiaire), donc faillible dans les deux sens. Les zones écartées doivent rester visibles et la case débrayable — exclure à tort masque un écart réel.
33. **`world.removeAll()` d'OpenSeadragon remet le cadrage à zéro** : reposer des calques (recoloration, capture) impose de relever centre et zoom avant, et de les restituer après l'ajout des deux images.
34. **Une teinte ne peut qu'éclaircir** : l'encre portée par l'alpha et composée sur blanc donne toujours un pixel plus clair que l'original. La détection doit donc analyser les plans **naturels**, jamais recolorés — mesuré, 10 différences contre 3. Et si l'on teinte quand même, les couleurs doivent rester sous le seuil d'encre (150).
35. **`setRotation` d'OpenSeadragon pivote autour du centre**, là où `setWidth` conserve le coin supérieur gauche : la rotation d'un calque n'a pas besoin du recentrage manuel qu'exige son redimensionnement. L'appliquer **après** la largeur et la position, dont dépend le pivot.
36. **La détection porte sur les murs par défaut** : `masqueMurs()` ne retient que les traits pleins, ce qui écarte par construction textes, cotes, trames et cartouches. Le noyau d'ouverture est **mesuré sur le dessin** et doit être **identique pour les deux plans** (`isolerMurs()`) — calibrés séparément, ils diffèrent (9 px contre 6 px sur les plans de production) et le plan le plus érodé voit toutes ses cloisons ressortir comme supprimées.
37. **Filtrer une zone sur l'aire de sa boîte est un piège** : un mur oblique a une boîte presque vide. Les seuils de `examinerZone()` portent sur l'aire du **contour** ; seul le plafond d'affichage (25 %) regarde la boîte, parce que le calque dessine des rectangles.
38. **`matchTemplate` sur un gabarit uniforme rend `NaN`** : `TM_CCOEFF_NORMED` divise par l'écart-type du gabarit. Comme `NaN < seuil` vaut faux, le score passe tous les tests et n'importe quelle position devient une correspondance parfaite. Toujours donner du contexte au gabarit, vérifier l'écart-type, et tester `Number.isFinite(maxVal)`.
39. **`updated_at` non auto-géré** : aucune table n'a de trigger PostgreSQL pour rafraîchir `updated_at` automatiquement — il faut le fixer explicitement dans chaque `.update(...)` qui en dépend (cf. `ecarts`, `visites`).
40. **`tailwind.config.ts` n'est pas chargé** : Tailwind v4 exige une directive `@config` dans le CSS, absente de `globals.css`. Toutes les extensions du fichier sont donc inertes — dont `min-h-touch` / `min-w-touch`, utilisées 191 fois : **aucune cible tactile n'est réellement contrainte à 44 px**. Écrire les tailles en dur (`min-h-[44px]`) tant que la configuration n'est pas rebranchée.
41. **`.material-symbols-outlined` est déclarée hors couche** dans `globals.css` : son `display: inline-block` bat les utilitaires Tailwind, qui sont dans une couche. Une classe de visibilité responsive (`xl:hidden`, `md:inline`…) posée directement sur une icône **n'a aucun effet** — la poser sur un `<span>` enveloppe.
42. **Le retour de la barre de navigation est hiérarchique**, jamais `history.back()` : en PWA installée il n'y a pas de bouton retour du navigateur et l'historique peut mener hors de l'application. Le parent ne se déduit pas du chemin — plusieurs niveaux intermédiaires n'ont pas de page (`/chantiers/<id>/visites`) — d'où la table explicite de `src/lib/utils/navigation-retour.ts`, à compléter à chaque nouvelle route.
43. **Une écriture refusée par la RLS ne lève aucune erreur** : l'`UPDATE` ne touche simplement aucune ligne, et PostgREST renvoie un succès. Tout `.update()` dont l'échec compte doit chaîner `.select()` et traiter le tableau vide comme un refus — vérifier `error` seul ne suffit pas.
44. **Une politique permissive `USING (true)` n'en est pas une** : les politiques permissives s'additionnent en OU, donc une seule ouverte annule toutes les autres sur la même commande. Relire `pg_policies` après chaque migration touchant la RLS (`select * from pg_policies where qual = 'true'`).
45. **Ne jamais écrire dans `audit_logs` en direct** : passer par `journaliser()` (`src/lib/audit.ts`). Le rôle `authenticated` n'a plus le droit d'écrire dans cette table, elle est en ajout seul, et le helper est le seul endroit qui vérifie le résultat de l'insertion.
46. **Un trigger `for each statement` ignore sa valeur de retour** : seul un `raise` interrompt la commande. `return null` y laisse passer l'opération, contrairement à un trigger `for each row`.
47. **`INSERT ... RETURNING` évalue la politique `SELECT`** de la ligne insérée, avant tout trigger `AFTER`. Un `.insert(...).select(...)` de Supabase échoue donc si la politique de lecture dépend d'une ligne qu'un trigger `AFTER` doit encore créer — et PostgreSQL annonce « new row violates row-level security policy », ce qui désigne à tort le `WITH CHECK` de l'insertion.
48. **L'accès aux chantiers a deux règles distinctes** : la lecture accepte la liaison `chantier_inspecteurs` **ou** `created_by`, l'écriture n'accepte que la liaison. Un créateur retiré par un administrateur voit encore son chantier mais ne peut plus rien y faire.
49. **Une URL signée ne s'écrit jamais en base** : elle expire. Les valeurs qui font un aller-retour par le navigateur (`reponses.photos`, `entreprises.logo_url`) doivent repasser par `canoniserUrlStockage()` avant l'enregistrement, sinon la base se remplit d'URL mortes — visibles seulement le lendemain.
50. **Un bucket privé mal cloisonné ne protège que des inconnus** : une politique de lecture `bucket_id = '…'` laisse tout compte connecté signer n'importe quel objet. Et attention aux **doublons de politiques** — il y en avait deux par bucket, permissives, donc en OU : en laisser une annule le cloisonnement.
51. **Les contrôles de mot de passe des pages d'authentification ne garantissent rien** : ils tournent dans le navigateur et `supabase.auth.signUp` est appelable directement. La contrainte qui engage est celle de Supabase Auth (longueur minimale, refus des mots de passe compromis), réglable uniquement dans le tableau de bord — ni par le code, ni par une migration.
52. **`getLimits()` est une barrière par rôle, pas par abonnement** : elle vit dans `src/lib/roles/limites.ts` (auparavant `lib/stripe/`, ce qui trompait) et ne lit jamais la table `subscriptions`. Six routes métier s'en servent pour autoriser PDF et email ; un compte « invité » ne peut faire ni l'un ni l'autre.
53. **`checkRateLimit()` est asynchrone** depuis la migration 049 : elle interroge Postgres. Tout nouvel appelant doit l'attendre, sinon la condition porte sur une `Promise` — toujours vraie, donc aucune limite.
54. **`eslint-disable-next-line` porte sur la ligne suivante, pas sur l'instruction suivante** : une justification multi-lignes intercalée entre la directive et le code la rend inopérante — ESLint signale alors la directive comme inutilisée *et* maintient l'erreur. Écrire la justification avant la directive, et viser la ligne exacte que le message désigne.
55. **Le motif « recopier les props dans l'état » se remplace par une clé** : `key={objet?.id}` sur le composant enfant le fait remonter, ses `useState` se réinitialisent depuis les props, et l'effet de recopie disparaît avec le rendu supplémentaire qu'il coûtait.
56. **Le serveur de dev ne reflète pas les changements de `@theme`** : Turbopack peut servir un CSS sans la variable ni la règle, `min-height` restant à `auto`, là où `npm run build` les génère. Vérifier toute modification du thème contre le build de production (`prod-local` dans `.claude/launch.json`), sinon on mesure un effet nul et on conclut à tort.
57. **Les valeurs de thème vivent dans le CSS, plus dans un fichier de config** : Tailwind v4 ignore `tailwind.config.ts` sans directive `@config`. Ajouter une valeur passe par `@theme { --spacing-… }` dans `globals.css`.
58. **La géométrie des calques se décide dans `comparaison/geometrie-calques.ts`**, module pur sans React ni OpenSeadragon. Toute règle nouvelle (ordre, opacité, échelle, rotation) s'y ajoute et s'y vérifie ; le hook ne fait que l'appliquer, dans l'ordre largeur → position → rotation.
59. **La recherche de l'assistant joint les termes par OU, celle de l'administration par ET** : une question en langue naturelle ne peut pas exiger que tous ses mots figurent dans un point de contrôle. `rechercher_points_controle` (migration 050) fait le OU **et** le classement `ts_rank_cd` — l'un sans l'autre ne vaut rien.
60. **`points_controle.base_legale` nomme un texte, pas un article** (« OTConst », « Suva 33024 ») et `critere` est vide sur les 487 lignes. Toute fonctionnalité qui promet une citation d'article précise se heurte à cela.
61. **`ts_rank_cd` classe sur la densité des termes dans le titre, pas sur la richesse du contenu** : un point intitulé « Garde-corps » sans base légale ni explications sort devant un point qui porte la règle des 2 m. Toute réduction du nombre de résultats doit être précédée d'un filtrage sur le contenu, sinon elle supprime exactement ce qui sert.
62. **Une photo prise hors ligne enregistre son URL *définitive*, pas son aperçu** : le chemin de stockage est déterministe et `offline/sync.ts` le reconstruit à l'identique. L'aperçu `blob:` vit dans un dictionnaire séparé (`resoudreApercu`) et ne doit jamais atteindre la base — même piège que les URL signées.
63. **Une CSP par route ne protège que le document qu'elle accompagne** : la page de comparaison est la seule à recevoir `'unsafe-eval'`, indispensable à OpenCV.js, mais un `<Link>` de Next.js y arrive **sans changer de document** et conserve la politique stricte de la page de départ — WebAssembly est alors refusé et la bibliothèque s'interrompt en silence. Les liens qui mènent à la comparaison doivent rester de simples `<a>`, et `wasmCompilable()` (`src/lib/opencv.ts`) dit en 0,5 ms si la page courante peut la faire tourner.
64. **`'wasm-unsafe-eval'` ne remplace pas `'unsafe-eval'` pour OpenCV.js** : le module démarre et `cv.Mat` devient une fonction, mais Embind ne peut plus lier ses types et le premier appel échoue sur « Cannot construct Mat due to unbound types ». `typeof cv.Mat === "function"` ne prouve donc pas que la bibliothèque est utilisable.
65. **Un refus du proxy ne laisse aucune trace applicative** : nginx répond 413 (corps trop volumineux) ou 502 (en-têtes trop volumineux) sans que Next.js voie la requête — pas de journal, pas de Sentry — et sa réponse HTML fait échouer le `reponse.json()` du client, qui retombe sur un message générique. Devant un échec sans trace applicative, lire `/var/log/nginx/error.log` en premier. Les routes qui reçoivent une image passent par `messageErreurEnvoi()` (`src/lib/utils/erreur-envoi.ts`), qui nomme le 413 et porte le code d'état à défaut.
66. **Les politiques d'écriture du stockage suivent la lecture** (migration 051) : un inspecteur écrit sous `<son chantier>/…` et `chantiers/<son chantier>/…`, l'administrateur seul écrit dans `base-documentaire/`, `points-controle/` et `logos/`, et seul l'administrateur supprime dans `rapports`. Tout nouveau chemin de stockage doit entrer dans l'une de ces formes, sinon l'envoi est refusé en 400 par l'API Storage — sans message utile côté application.
67. **`storage.objects` refuse tout DELETE direct** : le trigger `protect_objects_delete` de Supabase lève 42501 « Use the Storage API instead », quel que soit le rôle. Les politiques DELETE ne se testent que par l'API, et une purge d'orphelins passe par `storage.from(bucket).remove()` avec la clé `service_role` — jamais par SQL.
68. **La lecture d'une visite et l'écriture n'ont pas le même périmètre** (migration 052) : lecture pour l'inspecteur de la visite **ou** le rattaché au chantier, écriture pour le rattaché seulement — identique sur `visites`, `reponses` et `ecarts`. Un `update` de `visites` ou de `reponses` par un compte non rattaché touche 0 ligne sans erreur : chaîner `.select()` (piège n° 43).
69. **Supprimer un fichier de stockage avant sa ligne est une erreur** : la ligne peut être refusée par la RLS sans lever d'erreur, et le fichier est déjà parti. Toujours supprimer la ligne, vérifier le tableau renvoyé, puis le fichier ; un fichier non effacé se signale, il ne bloque pas.
70. **Les `NEXT_PUBLIC_*` entrent dans l'image Docker par `build args`**, jamais par le `.env` — que `.dockerignore` exclut désormais du contexte. Ajouter une variable publique demande trois lignes : `ARG`/`ENV` dans le `Dockerfile`, `args:` dans `docker-compose.yml`, et la valeur dans le `.env` du VPS. Un secret n'a rien à faire au build : il n'arrive qu'au conteneur en marche, par `env_file`.
71. **Tout ce qui recouvre le canevas OpenSeadragon doit porter `touch-action: none`** : OpenSeadragon ne le pose que sur son propre élément. Une couche SVG, une étiquette ou une légende posée par-dessus rend le geste au navigateur, qui fait défiler la page au lieu de déplacer le calque ou de tracer la forme — et annule les événements pointeur en cours. La zone du visualiseur porte `touch-none overscroll-contain` ; toute nouvelle couche interactive doit faire de même.
72. **`sshd` retient la PREMIÈRE valeur obtenue, pas la dernière** : les fichiers de `/etc/ssh/sshd_config.d/` sont lus dans l'ordre lexical et le premier qui fixe une directive la fige. Un durcissement numéroté `99-` arrive après `50-cloud-init.conf` — que cloud-init réécrit à `PasswordAuthentication yes` à chaque passage — et **n'a donc aucun effet**. Mesuré sur ce serveur : le fichier 50 disant `yes` battait le fichier 60 disant `no`. Le durcissement vit dans `01-durcissement.conf`. Corollaire : **relire un fichier ne prouve rien, seul `sshd -T` donne la configuration effective** — c'est ce qui avait fait croire pendant deux mois que le mot de passe était désactivé.
73. **GoTrue insère la ligne d'`auth.users` puis applique `app_metadata` par une mise à jour** : un déclencheur `AFTER INSERT` ne voit que `{"provider":"email","providers":["email"]}`, jamais les métadonnées passées à `auth.admin.createUser()`. Toute règle fondée sur `app_metadata` doit donc être portée par un **déclencheur de contrainte `DEFERRABLE INITIALLY DEFERRED`**, qui s'exécute à la validation et **relit la ligne** au lieu de se fier à `NEW` (migration 053). En `AFTER INSERT`, la garde bloque aussi la création par un administrateur — ce qui ne se voit qu'en la testant.
74. **Un refus d'inscription ne prouve pas que la garde fonctionne** : GoTrue rejette `@example.com` avant d'atteindre la base (« Email address is invalid ») et applique sa propre limite d'envoi d'emails (« email rate limit exceeded »). Tester avec une adresse réellement distribuable, espacer les essais, et **vérifier qu'aucun compte n'est resté en base** plutôt que de se fier au message d'erreur.
76. **Une clé `service_role` invalide est silencieuse** : le limiteur de débit et le journal d'audit autorisent en cas de panne, donc rien ne casse visiblement — l'application tourne simplement sans limite de débit ni traçabilité. Après toute rotation, forcer un appel réservé au `service_role` (`consommer_quota`, migration 049) avec la clé réellement chargée par le conteneur, et exiger un 200.
77. **Désactiver les clés Supabase héritées ne prend pas effet tout de suite** : mesuré, la clé a continué de répondre 200 une dizaine de secondes avant de passer à `401 Legacy API keys are disabled`. Tester juste après le clic fait conclure à tort que rien ne s'est passé ; réinterroger jusqu'au refus. Le tableau de bord, lui, bascule immédiatement sur « Re-enable », ce qui est le signal fiable que l'action est enregistrée.
78. **La production utilise les clés Supabase modernes** (`sb_publishable_` 46 caractères, `sb_secret_` 41), pas les JWT hérités de 208 caractères. Elles se renouvellent **une par une, sans toucher au secret JWT**, donc sans invalider de session — contrairement à ce que supposerait une rotation « classique ». Une valeur de clé ne transite jamais par une conversation, un commit ou une capture : saisie masquée, passage par variable d'environnement et non par la ligne de commande.
80. **`grep -r` ne suit pas les liens symboliques, `grep -R` si** : `/etc/nginx/sites-enabled/` n'en contient que, donc tout contrôle qui y cherche une directive avec `-r` ne trouve rien et conclut à tort à une dérive. Vaut pour toute inspection de configuration passant par un dossier `enabled`.
81. **Toute modification de `sshd` se valide avant de s'appliquer** : `sshd -t` d'abord, retrait du fichier si la syntaxe est refusée, puis `systemctl reload` — jamais `restart`, qui coupe le service alors que `ssh.socket` est en activation par socket. Et la vérification qui compte est une **nouvelle connexion** ouverte pendant que la précédente est encore là.

---

## ESLint

20 erreurs et 15 warnings connus (relevé du 2026-08-27, après suppression d'un worktree orphelin `.claude/worktrees/practical-buck` qui faisait scanner le code en double et gonflait le total à 34/27). Ne pas bloquer le développement sur ces erreurs existantes — les corriger progressivement.

```bash
npm run lint
```

Config : `eslint.config.mjs` (flat config ESLint 9, sans `FlatCompat`).

### Brouillons durables du cycle correctif (2026-09-15)

`src/lib/offline/cycle.ts` conserve chaque copie dans une base IndexedDB dédiée au scope compte/entreprise, sans migration des files de visite. `use-cycle-draft.ts` annonce la sauvegarde après commit local ; le dépôt et la transition attendent cette sauvegarde. Les octets des File et les UUID sont conservés, et une transition incertaine est rejouée exactement après réouverture. Toute reprise crée un nouvel identifiant de copie ; les anciennes copies restent disponibles, sans écrasement entre onglets ni envoi automatique. Une révision différente exige une comparaison explicite, puis la CAS serveur demeure autoritaire. Les API et migrations 066/067 restent inchangées. Détails, recette et limites : `docs/FEATURES.md` §31. Ce lot ne remplace pas le test physique mobile ni une restauration externe.

### Recette et sauvegardes Storage (2026-09-15)

Le contrôle connecté des brouillons est terminé sans écrire de données de recette en production. Les sauvegardes physiques Supabase ne couvrent pas les octets Storage. `scripts/backup/storage.cjs` propose leur copie chiffrée et leur restauration locale sans réseau ; ne jamais confondre validation de cet outil avec une restauration complète de la base. La procédure est dans `scripts/backup/README.md`. Les fichiers privés, la clé et les sorties de recette restent hors Git ; aucun projet facturé ni transfert de données vers une destination nouvelle sans autorisation explicite.

### Recette terrain et isolation HTTP (2026-09-15)

Deux entreprises fictives temporaires ont passé 30 contrôles GoTrue/TOTP, PostgREST, Storage et API avec des sessions utilisateur réelles. Le nettoyage des fixtures HTTP et leur absence ont été vérifiés. Résultats et limites : `docs/recette-terrain-2026-09-15.md`, spécification §33. Ce lot ne modifie ni code applicatif ni base : mise à jour du dépôt VPS après CI, image conservée.

Les deux visites du chantier « RECETTE MOBILE — 15 septembre 2026 » sont clôturées. La seconde contient une réponse et une photo JPEG vérifiée par HEAD ; son rapport est généré sans email. Conserver les sources clôturées ; ne pas les rouvrir ou les réécrire pour compléter la recette.

Le chantier fictif est désormais archivé à la demande de l’utilisateur : absent des listes actives et du tableau de bord, historique conservé. Ne pas présenter cet archivage réversible comme une purge définitive.

Confirmation ultérieure « ca fonctionne » reçue à la question sur la photo hors ligne puis retrouvée après reconnexion/rechargement Safari : retour utilisateur positif retenu pour ce parcours photo, avec conservation serveur vérifiée indépendamment. Ne plus présenter cette confirmation comme attendue. Le texte de remarque reste non testé, le modèle/version du système non renseignés et les réglages réseau non observés directement par l’agent.

### Retrait du bandeau de stockage ancien (2026-09-15)

À la demande de l’utilisateur, `OfflineProvider` n’affiche plus le bandeau permanent sur l’ancien stockage local et ne lance plus la détection réservée à ce bandeau. Les anciennes bases IndexedDB restent conservées séparément ; aucun effacement ou rattachement automatique. Garder l’isolation et le verrouillage de session existants. Spécification §34. Cette modification cliente nécessite une nouvelle image VPS et le rechargement des pages ouvertes, sans migration Supabase.

### Analyse IA des photos et champ de l’assistant juridique (2026-09-22)

`/api/photos/analyze` ne fait plus de `fetch` de l’URL canonique : le bucket `visite-photos` étant privé, elle répondait 400 et l’analyse échouait toujours. La photo est téléchargée par `supabase.storage.download()` avec le client utilisateur (RLS), doit être dans `visite-photos` avec l’identifiant de la visite en 2ᵉ segment, et son type est déduit des octets. Ne jamais télécharger côté serveur une URL de stockage issue du client ou de la base : passer par `referenceStockage()` puis le SDK. Dans `legal-assistant.tsx`, l’écran d’accueil n’est plus borné à 320 px (il repoussait le champ de saisie hors écran sur tablette) et le champ est amené en vue à l’ouverture. PR #84 et #85, déployées et confirmées en usage réel. Spécification §35–36.

Maintenance du 22 septembre 2026 : les deux visites de « AA - Chantier Test » (dont une terminée avec rapport envoyé) ont été supprimées sur demande explicite du propriétaire, via `scripts/maintenance/20260922-supprimer-visites-chantier-test.sql` (sauvegarde dans `maintenance_privee`, protections rétablies avant commit, fichiers retirés par l’API Storage). Exception ponctuelle, refusant un rejeu ; ne pas la généraliser aux clients. Spécification §37.

### Correction rapide des NC (2026-09-22)

Bouton « C’est corrigé » avec photo facultative sur la page de détail d’une NC (`ecart-cycle.tsx`). Il enchaîne planifier → pièces → soumettre → valider par `avancer_cycle_ecart_v2`, avec textes préremplis ; il ne doit jamais devenir un changement direct de statut. `executer()` porte l’envoi d’une demande conservée, `televerserPiece()` (`ecart-pieces.tsx`) l’envoi idempotent d’une pièce ; la reprise se fait à partir du statut relu. Déployé (PR #88) et confirmé en usage réel le 22 septembre 2026. Spécification §38.

### Sélection des points et création sur le terrain (2026-10-26)

La nouvelle visite et l'ajout en cours de visite passent par `SelecteurPoints` : recherche, pastilles de famille, puis les points directement. Il n'y a plus d'étape thèmes (450 thèmes pour 499 points). Les thèmes et catégories de la visite se déduisent de la sélection, et les clés `visite-themes-<id>` et `visite-selected-points-<id>` s'écrivent ensemble. Un inspecteur ou un administrateur crée un point uniquement par `creer_point_controle_terrain` (migration 068) : rôle, MFA, entreprise, thème « Ajouts terrain » de la catégorie, auteur, quota et journal. Le rejeu se fait sur l'UUID du point, conservé après une réponse incertaine. Ne pas rouvrir l'insertion directe dans `points_controle` aux inspecteurs, et ne pas réintroduire un rattachement au « premier thème sélectionné ». Spécification §43.

### Facturation mensuelle (2026-12-08)

Migration 069. Les factures ne s'écrivent **que** par les procédures `SECURITY DEFINER` de la migration ; aucune écriture directe, même administrateur. Le lien facture ↔ visite vit dans `facture_sources` (les visites clôturées sont figées par la 059), unique par visite. Le numéro n'est attribué qu'à `emettre_facture`, compteur verrouillé dans la même transaction ; ne jamais introduire de séquence. Une facture émise est immuable et son PDF se rend depuis l'instantané, jamais depuis les paramètres courants. La route `tache-mensuelle` est la seule route sans session : secret `FACTURATION_CRON_SECRET`, appel local uniquement, correspondance exacte dans le middleware. Ne pas saisir d'IBAN ni de coordonnées réelles dans le code, les tests ou les PR (dépôt public). Voir `README-facturation.md` et §44.

### Plans PE/EXE non marqués (2026-12-11)

La page de comparaison propose de désigner le plan PE et le plan EXE parmi les documents du chantier quand l'un des deux manque (`attribution-plans.tsx`), et le dépôt d'un plan propose son type. Toute numérotation de version passe par `src/lib/utils/plans-pe-exe.ts` ; ne pas recopier la règle dans un composant. Toute écriture de marquage chaîne `.select("id")`. Spécification §45.

### Ajustement automatique des calques (2026-12-11)

Bouton « Ajuster » de la comparaison : similitude estimée par RANSAC (`src/lib/comparaison/ajustement-calques.ts`, pur et testé) sur des paires ORB (`apparier-plans.ts`), appliquée au calque du dessus puis verrou ouvert pour finir à la main ; « Annuler l'ajustement » restaure la géométrie d'avant. Garder le refus sous 25 concordants ou 1 % des paires : un hasard sur des motifs répétés en atteint 16. Ne pas réintroduire le contrôle croisé ni le masque des murs dans l'appariement (mesuré : 9 paires justes au lieu de 572). Apparier les plans naturels, jamais recolorés. Le chargeur d'OpenCV (`src/lib/opencv.ts`) réessaie une fois quand le fichier n'a pas pu être chargé (`?essai=`, sans cache), puis nomme la cause : code HTTP, réseau, politique de sécurité ou exécution refusée (extension de blocage). Un échec du runtime ou un délai dépassé ne se réessaie pas. Ne pas revenir à « vérifiez votre connexion » : un `onerror` de script ne porte aucune cause. Spécification §46.

### Accès des contrôleurs à leur entreprise (2026-12-12)

Migration 071. Un inspecteur actif est rattaché par la base à tous les chantiers de son entreprise (nouveau chantier, nouvel inspecteur, promotion, réactivation). `chantier_inspecteurs` reste la seule source de l'accès : ne pas ajouter de politique « même entreprise » à côté, ni écrire ces liaisons depuis le client. Passer un inspecteur en « invité » retire ses liaisons. Un compte se **désactive** (`profiles.desactive_le`, route `activation-compte`), il ne se supprime plus : l'historique porte son nom. `session_mfa_valide`, `user_role` et `user_entreprise` refusent un compte désactivé ; toute nouvelle garde doit passer par elles. Le dernier administrateur actif d'une entreprise ne peut être ni désactivé ni rétrogradé. Spécification §47.

### Inscription des entreprises et plateforme (2026-12-12)

Migration 072. Une entreprise s'inscrit par `/inscription` : lien par email, puis mot de passe ; aucun compte avant cette preuve, jeton conservé sous forme d'empreinte, jamais de texte saisi dans l'email. Les inscriptions sont fermées par défaut (`plateforme_reglages`) et ne doivent pas être ouvertes avant le référentiel de départ. Le superutilisateur est une ligne de `securionis_prive.plateforme_administrateurs`, pas un rôle : `est_superutilisateur()` exige le second facteur et n'ouvre **aucune** donnée d'une autre entreprise ; ne pas l'ajouter aux politiques RLS. `entreprises.suspendue_le` ferme tout par `session_mfa_valide`, `user_role` et `user_entreprise`. Les clients n'écrivent dans `entreprises` que les colonnes de coordonnées (droits par colonne) : toute nouvelle colonne modifiable demande un `grant`. Tout nouvel envoi d'email passe par `refuserSiQuotaEmails`. ⚠️ Supabase refuse, sur les appels API, un `UPDATE`/`DELETE` sans `WHERE`, même dans une fonction `SECURITY DEFINER` ; PostgreSQL seul ne le montre pas. Spécification §48.

### Référentiel de départ des nouvelles entreprises (2026-12-12)

Migration 073. Une entreprise inscrite reçoit sa copie des points standards actifs de l'entreprise modèle (`plateforme_reglages.entreprise_modele`), dans la transaction qui la crée. Les identifiants des copies viennent de `securionis_prive.id_copie(source, entreprise)` : ne pas les générer autrement, les liens entre points et documents en dépendent. Les fichiers sont copiés ensuite par `copierDocumentsDepart` (après la réponse, reprise depuis `/plateforme`) ; la file `documents_a_copier` fait foi et un document n'est inscrit qu'une fois son fichier présent. `documents_depart` est une **liste fermée** : un document ajouté par l'entreprise modèle n'est jamais distribué sans y être inscrit. En revanche, une modification d'un point standard du modèle se retrouve chez les entreprises inscrites ensuite. Spécification §49.

### Contact, IA, facturation et numéros par entreprise (2026-12-12)

Migration 074, à appliquer **avant** le code. Aucune adresse ni marque d'une entreprise dans `src/` (un test le vérifie) : les emails passent par `avertissementReponse(entreprise.email)`, la marque commune est « Securionis Chantiers ». Tout nouvel appel à l'IA passe par `refuserSiQuotaIa` juste avant l'appel payant ; `entreprises.max_ia_mois` null = sans limite. La facturation est réservée à l'entreprise d'origine : seule `facturation_autorisee()` en décide, et toute nouvelle table de facturation doit porter la politique restrictive du même nom. `ecarts.numero` est attribué par le déclencheur `numeroter_ecart` (compteur `securionis_prive.compteurs_nc`, verrouillé) : ne jamais le calculer ni l'envoyer depuis le client. Spécification §50.

### Export, départ et suppression d'une entreprise (2026-12-12)

Migration 075, à appliquer **avant** le code. `securionis_prive.perimetres()` est la liste unique des tables d'une entreprise, pour l'export comme pour la destruction : **toute nouvelle table publique doit y être ajoutée** (et à `TABLES_EXPORTEES`), sinon la destruction refuse de s'exécuter, et son déclencheur `a_depart_lecture_seule` doit être posé. La destruction n'est jamais automatique et n'a qu'un appelant, `api/plateforme/destruction` ; l'échéance se calcule depuis l'envoi réel de l'avertissement. Les cinq gardes d'immuabilité commencent par un test `en_destruction()` : toute réécriture de l'une d'elles doit le conserver, sans l'élargir aux rôles de l'API. Toute route appelée par une minuterie passe par `refuserSiPasMachine` (`src/lib/machine.ts`). ⚠️ Next.js pose lui-même `x-forwarded-for` sur toute requête : sa présence ne prouve pas le passage par un proxy, et un test qui appelle la route sans Next.js ne le montre pas. Spécification §51.

### Contrat accepté à l'inscription (2026-12-12)

Migration 076, à appliquer **avant** le code. Le contrat de traitement des données est un PDF publié depuis `/plateforme` et conservé dans `securionis_prive.contrats` : ne jamais mettre son texte dans le dépôt, qui est public. Une version publiée est immuable ; l'acceptation porte sur son empreinte et s'écrit dans la transaction qui crée l'entreprise. Ne pas précocher la case, ni permettre d'ouvrir les inscriptions sans contrat. Toute police se sert depuis `public/fonts`, sans domaine tiers dans la CSP, et son extension doit être exclue du `matcher` de `src/middleware.ts`, sinon elle est redirigée vers `/login`. Spécification §52.

### Déclaration de confidentialité et durées de conservation (2026-12-12)

Migration 077, à appliquer **avant** le code. La déclaration se publie depuis `/plateforme` en Markdown et se lit sur `/confidentialite`, sans compte ; son texte n'est pas dans le dépôt. `src/lib/confidentialite.ts` en lit un sous-ensemble et le rend par React : ne jamais le convertir en HTML. `verifierDeclaration` refuse un texte incomplet (crochets, liste à compléter) ; ne pas contourner ce refus. `purger_donnees_expirees()` efface chaque jour ce que le texte promet d'effacer (connexions 90 jours, demandes inachevées 7 jours, compteurs 1 jour) : changer une durée demande de republier la déclaration, et tout nouveau traitement de données personnelles (outil de mesure, Sentry, fournisseur, conservation) demande de la mettre à jour. Cette fonction ne doit jamais toucher une donnée d'entreprise. Spécification §53.

### Exports en flux (2026-12-13)

Toute route qui renvoie une archive passe par `zipEnFlux()` (`src/lib/utils/zip-flux.ts`) et s'ouvre par un simple lien. Ne jamais construire un ZIP entier en mémoire avant de répondre : nginx coupe à 60 s sans réponse et renvoie une page HTML. Les noms de dossiers venant de la base passent par `segmentSur()`. Spécification §54.

### Identité BTP-UP et signalisation de chantier (2026-12-14)

Décision du propriétaire : l'interface web porte la marque BTP-UP, écrite **uniquement** dans `src/lib/marque.ts`. `tests/identite.test.cjs` refuse ce nom ailleurs, ainsi que tout fichier dont le nom le contient. Les palettes Tailwind (blue, gray, green, red, amber, purple, teal…) sont **remappées** sur la charte dans `@theme`. Le vert ne sert qu'à la conformité, le rouge qu'aux NC et aux dangers, l'orange qu'à l'action principale et à l'attention. L'état d'un constat s'affiche avec `SigneEtat` (forme avant couleur) : ne pas inventer de cinquième forme ni en détourner une. Bouton principal : `.bouton-principal` (orange, texte bleu nuit, jamais blanc) ; secondaire : `.bouton-secondaire`. Les règles globales restent en `@layer base` et les classes de bouton en `@layer components` : une règle hors couche battrait les utilitaires. Vérifier tout changement de thème sur le build de production. Emails, PDF, rapport Word, manuel et archives portent aussi la marque : tout email se termine par `piedMarque()`, tout pied de PDF par `MENTION_DOCUMENT`, et l'en-tête d'un rapport reste celui de l'entreprise. Ne jamais modifier un PDF déjà publié. Spécification §55.


### Saisie sur le terrain (2027-01-01)

Les règles d'écran d'une visite sont pures et testées (`src/lib/visites/saisie.ts`, `brouillons.ts`). Repli et filtre **masquent** un `ChecklistItem` avec `hidden`, ils ne le démontent jamais : la saisie et l'envoi des photos vivent dans le composant. Après un `await`, relire valeur, remarque et photos par les références (`photosCourantes()`), pas par la fermeture. Un brouillon n'est retiré qu'après l'écriture locale de la réponse. Spécification §57.
