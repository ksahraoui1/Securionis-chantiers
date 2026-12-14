# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

**Utilisateur principal : l'inspecteur sur le chantier.** Chargé de sécurité
(santé et sécurité au travail) qui conduit une visite d'inspection : il parcourt
la checklist des points de contrôle, constate, prend des photos, les annote et
saisit les non-conformités. Il travaille sur **tablette**, debout, souvent avec
des **gants**, en extérieur et avec un **réseau instable ou absent**.

Publics secondaires, confirmés par l'usage de l'application :

- l'inspecteur au bureau, qui prépare les visites, relit, génère et envoie les
  rapports, et suit la correction des non-conformités ;
- l'administrateur de l'entreprise, qui gère les comptes, le référentiel des
  points de contrôle, les documents, l'entreprise et la facturation ;
- l'invité, en lecture et aux droits limités ;
- les destinataires des rapports (maîtres d'ouvrage, entreprises du chantier),
  qui ne se connectent pas et reçoivent les rapports en pièce jointe.

## Product Purpose

Securionis Chantiers sert à mener, documenter et prouver les inspections de
sécurité sur les chantiers de construction en Suisse : visites, checklists,
photos, non-conformités et leur cycle de correction, rapports PDF envoyés par
email. Le succès, c'est une visite menée sur place sans friction et un rapport
qui tient comme preuve, y compris après un accident.

## Positioning

- **Référentiel SUVA intégré** : près de 500 points de contrôle issus des
  référentiels SUVA et de l'OTConst, regroupés en familles et catégories, avec
  base légale et documents de référence, prêts à l'emploi.
- **Preuve opposable** : rapports versionnés et jamais écrasés, visites
  clôturées figées, archives des sources hachées, avenants en ajout seul,
  journal d'audit — utilisables après un accident.
- **Travail hors ligne** : réponses et photos conservées sur l'appareil sans
  réseau et synchronisées au retour, sans perte.
- **Comparaison de plans PE/EXE** : superposition, recalage et détection
  automatique des différences entre plans d'enquête publique et plans
  d'exécution, avec création de non-conformités depuis une annotation.

## Operating Context

- Visites sur chantier, à la tablette, avec PWA installée (pas de bouton retour
  du navigateur) ; préparation et suivi au bureau sur ordinateur.
- Rapports PDF envoyés par email aux destinataires du chantier ; les
  non-conformités suivent un cycle planifier → soumettre → vérifier, avec
  pièces de preuve.
- Plateforme multi-entreprises : chaque entreprise a ses inspecteurs, ses
  chantiers, son référentiel et son logo, cloisonnés.
- Assistant juridique et analyse de photos par IA, ancrés sur le référentiel et
  présentés comme des aides, pas comme une expertise.

## Capabilities and Constraints

- Application Next.js existante (App Router, Tailwind CSS v4), en français.
- **Cibles tactiles de 44 × 44 px minimum** sur toute l'interface (usage au
  doigt et avec des gants).
- Barre de navigation horizontale dès 768 px, menu repliable en dessous ;
  retour hiérarchique dans la barre.
- Icônes Material Symbols par ligature : chaque icône porte `translate="no"`.
- Sécurité stricte (CSP avec nonce, pas de domaine tiers pour les polices ni les
  scripts) : toute ressource visuelle est servie depuis l'application.
- Rôles : administrateur, inspecteur, invité ; certaines actions (PDF, email)
  sont réservées selon le rôle.
- Vocabulaire métier : chantier, visite, point de contrôle, famille, catégorie,
  thème, réponse (conforme, non conforme, remarques…), non-conformité (NC),
  écart, rapport, avenant, plan PE, plan EXE, destinataire.

## Brand Commitments

- **BTP-UP partout** : décision du propriétaire du 14 décembre 2026, l'interface
  doit porter la marque BTP-UP.
- Appliquée à l'interface web le 14 décembre 2026 : le nom vit dans
  `src/lib/marque.ts`, seul endroit où le test d'identité l'accepte. Emails,
  PDF et manuel portent encore « Securionis Chantiers » (décision ouverte).
- Chaque entreprise cliente apporte son nom et son logo, utilisés dans ses
  rapports et sa signature d'email.
- Code couleur métier établi : plan PE en vert (#2E7D32), plan EXE en orange
  (#E67E22).

## Evidence on Hand

- Référentiel réel : points de contrôle avec base légale (nom de texte, pas
  d'article), explications et objet ; documents de référence associés.
- Chantiers, visites, rapports et plans de production réels — données de
  clients, à ne jamais reproduire dans des maquettes ou des captures publiques.
- Aucun témoignage, tarif public ni chiffre de performance confirmé : ne pas en
  inventer.

## Product Principles

1. **Le terrain d'abord** : chaque écran de visite doit se manier debout, au
   doigt, avec des gants, sans réseau.
2. **La preuve ne se réécrit pas** : ce qui est clôturé, envoyé ou archivé
   reste tel quel ; une correction s'ajoute, elle ne remplace pas.
3. **Dire la vérité sur ce que fait l'outil** : une aide automatique (IA,
   détection de différences, priorité calculée) est présentée comme telle.
4. **Aucune action n'échoue en silence** : un refus, une perte de réseau ou une
   donnée en attente se voient et disent quoi faire.

## Accessibility & Inclusion

- Cibles tactiles de 44 × 44 px minimum.
- Lisibilité en extérieur et en plein soleil sur tablette ; usage avec des gants.
- Interface en français ; `lang="fr"` et icônes protégées de la traduction
  automatique.
