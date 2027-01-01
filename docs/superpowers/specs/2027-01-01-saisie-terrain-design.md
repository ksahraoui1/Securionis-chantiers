# Saisie sur le terrain — lots 1 et 2

## Intention

Faciliter la saisie d'une visite sur le chantier : ne plus rien perdre, et faire
moins de gestes. Demandé le 1er janvier 2027.

**Hors périmètre** : photo d'abord, visite de suivi, constats types (lot 3) ;
rouvrir une visite sans réseau ; tout bouton « tout conforme ».

**Contraintes** : aucune migration, aucun changement de la synchronisation, de la
clôture serveur, des archives ni du PDF. Les brouillons restent liés au compte et
à l'entreprise (`offlinePreferenceKey`).

## Approches envisagées pour les saisies sans réponse

| Approche | Pour | Contre |
|---|---|---|
| **Brouillon sur l'appareil (`localStorage`)** — retenue | aucun changement de base ni d'IndexedDB | ne suit pas sur un autre appareil, absent de l'export des saisies |
| Nouveau magasin IndexedDB | entre dans l'export | changement de version de la base locale, risque sur la file existante |
| Réponse « à compléter » sur le serveur | visible partout | migration, contraintes, clôture et PDF à revoir |

## Lot 1 — ne plus perdre de saisie

1. **Remarque avant la réponse.** Elle est conservée à chaque frappe. Le point
   affiche « Choisissez une réponse pour enregistrer ». Dès que la réponse est
   choisie, remarque et photos partent ensemble et le brouillon est effacé.
2. **Champs de visite.** « Renseignements donnés par », « Remarques générales »
   et les délais (par non-conformité) sont conservés, puis effacés après une
   clôture confirmée.
3. **Avant la clôture.** Si un point a une remarque ou une photo sans réponse, la
   validation s'arrête, nomme les points et mène au premier. Aujourd'hui la
   remarque disparaît sans avertissement, et la photo bloque la clôture sans dire
   sur quel point.

## Lot 2 — moins de gestes

4. **Ordre.** Points groupés par famille puis catégorie, avec un intertitre, au
   lieu de l'ordre alphabétique. Un point ajouté se range dans son groupe, et la
   numérotation à l'écran suit. Le PDF ne change pas.
5. **Navigation.**
   - Filtre « À traiter » (points sans réponse).
   - Bouton « Point suivant » dans le bandeau.
   - Familles en pastilles défilables sous 1024 px.
   - Un point « Conforme » ou « Pas nécessaire » se replie en une ligne quand on
     passe au suivant, ou à la réouverture ; un toucher le rouvre. « Non-conforme »
     et « Remarques » restent ouverts.
6. **Photos.**
   - La photo est enregistrée dès la prise de vue ; l'annotation s'ouvre à la
     demande.
   - Boutons « Annoter » et « Supprimer » toujours visibles, 44 px.
   - Confirmation avant suppression.
   - Plusieurs photos à la fois depuis la galerie, dans la limite de 10.
7. **Délais.** « Immédiat », « 7 jours », « 30 jours » remplissent le champ, qui
   reste libre.

## Laissé à la réalisation

- Repli et filtre **masquent** les points sans les démonter : la saisie et l'envoi
  des photos d'un point vivent dans son composant.
- L'ajout de plusieurs photos ne doit pas écraser les précédentes (`photos` est
  lu depuis la fermeture dans `checklist-item` et `use-photo-upload`).
- Les règles de tri, de filtre et de brouillon vont dans un module pur, testé dans
  `tests/`.

## Vérification

Tests du module pur, `npm run test:security`, `tsc`, lint, build, puis recette sur
écran de téléphone et de tablette : saisie, rechargement, clôture.
