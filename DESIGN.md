---
name: BTP-UP — Securionis Chantiers
description: La plateforme suisse du chantier — inspection SST sur tablette, en plein soleil, avec des gants.
colors:
  marine: "#002855"
  marine-clair: "#1e4e8c"
  nuit: "#001428"
  up: "#e67e22"
  up-survol: "#ea9442"
  up-fonce: "#d35400"
  up-texte: "#9a4a07"
  orange-texte-600: "#a8520a"
  conforme: "#2e7d32"
  conforme-fond: "#edf5ee"
  conforme-texte: "#154a19"
  nc: "#b41e1e"
  nc-fond: "#fbecec"
  nc-texte: "#6e1010"
  attention-fond: "#fdf3e9"
  marine-voile: "#eef2f8"
  blanc: "#ffffff"
  fond: "#f8f9fa"
  trait: "#d5dae1"
  gris-controle: "#6e7580"
  gris-legende: "#575e68"
  gris-texte: "#464c55"
  gris-corps: "#23272d"
  gris-encre: "#15181c"
typography:
  chiffre:
    fontFamily: "Inter, Helvetica, Arial, sans-serif"
    fontSize: "32px"
    fontWeight: 800
    lineHeight: 1.25
  titre-page:
    fontFamily: "Inter, Helvetica, Arial, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: 1.33
  titre-point:
    fontFamily: "Inter, Helvetica, Arial, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 700
    lineHeight: 1.375
  corps:
    fontFamily: "Inter, Helvetica, Arial, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.5
  bouton:
    fontFamily: "Inter, Helvetica, Arial, sans-serif"
    fontSize: "15px"
    fontWeight: 700
    lineHeight: 1.25
  legende:
    fontFamily: "Inter, Helvetica, Arial, sans-serif"
    fontSize: "13px"
    fontWeight: 600
    lineHeight: 1.4
rounded:
  signe: "3px"
  sm: "4px"
  md: "6px"
  lg: "8px"
spacing:
  touch: "44px"
  reponse: "64px"
  validation: "56px"
  page: "16px"
  carte: "20px"
  colonne-familles: "232px"
components:
  bouton-principal:
    backgroundColor: "{colors.up}"
    textColor: "{colors.nuit}"
    typography: "{typography.bouton}"
    rounded: "{rounded.lg}"
    padding: "0 16px"
    height: "{spacing.touch}"
  bouton-principal-survol:
    backgroundColor: "{colors.up-survol}"
    textColor: "{colors.nuit}"
  bouton-secondaire:
    backgroundColor: "{colors.blanc}"
    textColor: "{colors.marine}"
    rounded: "{rounded.lg}"
    padding: "0 16px"
    height: "{spacing.touch}"
  bouton-secondaire-survol:
    backgroundColor: "{colors.marine-voile}"
    textColor: "{colors.marine}"
  bouton-reponse:
    backgroundColor: "{colors.blanc}"
    textColor: "{colors.gris-corps}"
    rounded: "{rounded.lg}"
    padding: "0 12px"
    height: "{spacing.reponse}"
  bouton-reponse-conforme:
    backgroundColor: "{colors.conforme-fond}"
    textColor: "{colors.conforme-texte}"
  bouton-reponse-nc:
    backgroundColor: "{colors.nc-fond}"
    textColor: "{colors.nc-texte}"
  carte:
    backgroundColor: "{colors.blanc}"
    rounded: "{rounded.lg}"
    padding: "{spacing.carte}"
  nav-actif:
    backgroundColor: "{colors.marine}"
    textColor: "{colors.blanc}"
    rounded: "{rounded.lg}"
    height: "{spacing.touch}"
  bandeau-avancement:
    backgroundColor: "{colors.marine}"
    textColor: "{colors.blanc}"
    rounded: "{rounded.lg}"
    padding: "12px 16px"
  badge-statut:
    typography: "{typography.legende}"
    rounded: "{rounded.md}"
    padding: "4px 8px"
---

# Design System: BTP-UP — Securionis Chantiers

## Overview

**Creative North Star: « Signalisation de chantier »**

L'interface se lit comme la signalétique d'un chantier : un panneau dit son sens par sa forme avant sa couleur, il reste lisible au soleil, à distance, pour un daltonien, et il ne change jamais de sens d'un endroit à l'autre. Tout le système découle de là. Le fond est blanc franc, l'encre est bleu marine, l'orange BTP-UP désigne le geste à faire, et seuls deux sens sont colorés en propre : le vert de la conformité, le rouge de la non-conformité. Les quatre panneaux d'état (carré coché, cercle barré, triangle d'avertissement, carré barré) portent la signature du monde et reviennent sur chaque écran qui parle d'un constat.

La marque est BTP-UP, d'après la charte graphique du propriétaire (`docs/Charte_Graphique_BTP-UP.docx`, `docs/Logo-BTP-UP.png`). Les images de `public/marque/` (icône, wordmark, favicon, icônes PWA 180/192/512) ont été **découpées dans les images mêmes de la charte**, sans redessin ; le nom n'est écrit qu'une fois, dans `src/lib/marque.ts` (`NOM_MARQUE`, `SIGNATURE_MARQUE`). Le monde a été assigné par le tirage Impeccable (`seed:58478d0e7e88b9fa`), maquette approuvée dans `.impeccable/mocks/decision/assigned.html` ; ce document décrit ce qui a été livré (`docs/FEATURES.md` §55), pas la maquette.

La charte est suivie sauf sur deux points, écartés pour la lisibilité en extérieur : le texte du bouton principal est bleu nuit et non blanc, et les légendes n'emploient jamais le gris clair de la charte (#8C8C8C, 3,4:1). Rejeté explicitement : les dégradés, les ombres décoratives, les fonds de tuile teintés pour dire un état, l'orange pour désigner un rôle.

**Key Characteristics:**
- Forme avant couleur : chaque état a son panneau, toujours le même.
- Fond blanc, encre marine, une seule action orange par écran.
- Vert et rouge réservés à leur sens ; tout le reste est marine ou gris.
- Cibles de 44 px au minimum, 64 px pour répondre à un point.
- Plat : des traits, pas d'ombres.

## Colors

Une palette de signalétique : un bleu marine dominant, un orange d'action, deux couleurs de sens, et des gris froids assez foncés pour être lus au soleil.

### Primary
- **Marine BTP-UP** (#002855) : encre de l'interface — titres (`h1`–`h3` en couche `base`), liens de navigation, onglet actif plein, contour des boutons secondaires, cadre du point en cours, bandeau d'avancement.
- **Marine clair** (#1e4e8c) : anneau de focus, liens secondaires (« Voir » des tuiles), teinte de remplacement des anciennes palettes hors charte (purple, teal).
- **Bleu nuit** (#001428) : texte posé sur l'orange (bouton principal, point du triangle d'avertissement), texte de sélection.

### Secondary
- **Orange UP** (#e67e22) : fond du bouton principal et du panneau « remarques ». Survol #ea9442. Jamais en texte sur blanc.
- **Orange texte** (#9a4a07, et `orange-600` #a8520a à 5,4:1) : seule forme lisible de l'orange en texte.
- **Fond d'attention** (#fdf3e9) : bandeaux d'avertissement (second facteur), statut « en correction ».

### Tertiary
- **Conforme** (#2e7d32) : carré coché, réponse « Conforme » choisie (contour, fond #edf5ee, texte #154a19), NC corrigée.
- **NC** (#b41e1e) : cercle barré, réponse « Non-conforme » choisie (fond #fbecec, texte #6e1010), annonce de la NC à la clôture, compteur de NC ouvertes, déconnexion, dangers.

### Neutral
- **Blanc** (#ffffff) : fond de toutes les pages connectées, des cartes, des tuiles d'indicateurs.
- **Fond** (#f8f9fa) : réservé aux colonnes latérales (colonne « Familles de la visite »).
- **Trait** (#d5dae1) : bordure des cartes, de la barre de navigation, du pied de page, de la barre de validation collée.
- **Gris contrôle** (#6e7580, `gray-400`, ≈ 4,6:1) : contour minimal d'un contrôle interactif sur fond blanc (boutons de réponse non choisis).
- **Gris légende** (#575e68, `gray-500`) : le texte le plus clair autorisé — légendes, adresses, états vides.
- **Gris texte** (#464c55, `gray-600`) et **gris corps** (#23272d, `gray-800`, texte du `body`), **encre** (#15181c, `gray-900`).

Les palettes Tailwind déjà écrites dans le code (blue, indigo, sky, gray, slate, green, emerald, red, amber, orange, yellow, purple, teal, rose, stone) sont **remappées** dans `@theme` sur ces couleurs : blue → marine, gray → neutres froids foncés, green → conforme, red → NC, amber/orange/yellow → orange UP, purple/teal → marine clair. Le nouveau code emploie les noms de marque (`bg-marine`, `text-nuit`, `bg-up`, `border-trait`, `bg-fond`).

### Named Rules

**The Deux Sens Rule.** Le vert ne dit que « conforme », le rouge ne dit que « non-conformité ou danger ». Une visite terminée, un chantier actif, un PDF généré sont en marine, jamais en vert.

**The Orange Agit Rule.** L'orange désigne l'action principale et l'attention ; il ne désigne jamais un rôle (administrateur plein marine, inspecteur au contour marine, invité en gris).

**The Nuit sur Orange Rule.** Le texte d'un fond orange est bleu nuit #001428 (6,5:1), jamais blanc (2,85:1, refusé).

## Typography

**Police unique :** Inter (Helvetica, Arial, sans-serif), auto-hébergée en fichier variable (`public/fonts/inter-latin.woff2`, `inter-latin-ext.woff2`) — la CSP n'autorise aucun domaine tiers. Imposée par la charte BTP-UP. Les icônes sont des Material Symbols Outlined, également auto-hébergés, toujours `translate="no"`.

### Hierarchy
- **Chiffre** (800, 32px, 1,25, chiffres tabulaires) : valeur des tuiles d'indicateurs du tableau de bord, en marine.
- **Titre de page** (700, 1,25rem en mobile, 1,5rem dès 640px) : `h1` des pages, marine, `text-wrap: balance`.
- **Titre de point** (700, 17px en mobile, 1,125rem dès 640px, interligne serré) : intitulé d'un point de contrôle, marine.
- **Corps** (400, 15px) : texte courant, champs de saisie, libellés de navigation (600, 700 si actif).
- **Bouton** (700, 15px ; 600 pour le secondaire) : actions. La validation de visite monte à 1,125rem.
- **Légende** (600 à 700, 13px) : numéro et base légale d'un point, badges de statut, compteurs, annonce de la NC. Jamais plus clair que `gray-500`.

Les compteurs (« n / N répondus », totaux par famille) sont en chiffres tabulaires.

## Layout

Conteneur centré de 1152px au plus (`max-w-6xl`) avec 16px de marge latérale ; contenu à 24px du haut. Barre de navigation collée de 64px ; le bandeau d'avancement d'une visite se colle juste dessous (top 64px) et passe bord à bord en mobile.

Points de rupture effectivement employés : 640px (titres, marges du bandeau), 768px (barre de navigation horizontale pour tous les rôles, libellés réduits à l'icône jusqu'à 1280px ; remarque et photos côte à côte ; réponses sur 4 colonnes au lieu de 2), 1024px (colonne « Familles de la visite » de 232px à gauche de la checklist, tableau de bord en 2 colonnes, 4 tuiles), 1280px (libellés de navigation, logo et nom de l'entreprise cliente).

Rythme : écarts de 8, 10, 12, 16 et 24px ; cartes en 16px (20px dès 640px) de marge intérieure ; listes séparées par des filets `gray-100`. La validation de visite vit dans une barre collée en bas, fond blanc à 95 %, filet `trait` au-dessus.

## Elevation & Depth

Plat. La profondeur se dit par des traits et par l'aplat marine (navigation active, bandeau d'avancement), jamais par des ombres sur les cartes ou les tuiles. Le survol d'une tuile ou d'une carte cliquable change la couleur de son contour (trait → marine), il ne la soulève pas.

**Shadow Vocabulary :** aucune ombre n'est un jeton du système. La seule ombre constatée dans le parcours principal est celle de la fenêtre modale (`shadow-xl` de Tailwind), qui la détache de son voile ; elle est tolérée pour cette superposition et ne s'étend à rien d'autre.

**The Trait Pas l'Ombre Rule.** Une carte est séparée du fond blanc par un trait #d5dae1 de 1px ; mise en avant, elle prend un trait marine de 2px. Aucune ombre décorative.

## Shapes

Coins doucement arrondis et constants : 8px pour les boutons, cartes, champs, onglets, bandeaux ; 6px pour les badges de statut et les entrées de colonne ; 4px pour les petites étiquettes. Les panneaux d'état ont leurs propres coins (3 sur 24 unités) et leurs formes géométriques pures.

Bordures : 1px `trait` pour les cartes et la structure ; 2px marine pour le bouton secondaire et le point en cours ; 2px pour les boutons de réponse (`gray-400` au repos, couleur du sens une fois choisis). Les contrôles interactifs sur fond blanc ont un contour d'au moins `gray-400`.

## Components

### Panneaux d'état (composant signature)
*La forme dit l'état ; la couleur le confirme.* `SigneEtat` (`src/components/ui/signe-etat.tsx`), SVG 24×24 mis à l'échelle (14 à 26px).
- **Conforme** : carré plein #2e7d32, coche blanche.
- **Non-conforme** : cercle blanc cerclé et barré de #b41e1e (interdiction).
- **Remarques** : triangle #e67e22, point d'exclamation #001428 (avertissement).
- **Pas nécessaire** : carré au trait #575e68 barré horizontalement.
- **Sans réponse** : carré au trait #8a929c, vide.
- Variante `surFonce` sur marine (carré vide #8fa6c6, trait #c9d4e5). Nom accessible par `titre` seulement quand aucun libellé n'accompagne le signe.
- Repris par la checklist, le bandeau d'avancement, les statuts de NC (ouverte = cercle barré, en correction = triangle, à vérifier = carré vide, corrigée = carré coché), la carte de chantier, la chronologie, le rapport et les tuiles du tableau de bord.

### Boutons
*Un seul geste orange par écran ; le reste au contour marine.*
- **Principal** (`.bouton-principal`) : orange #e67e22, texte bleu nuit gras 15px, 44px de haut, 16px de côté, coins 8px ; survol #ea9442 ; désactivé à 50 %. La validation de visite en est la forme pleine largeur, 56px, texte 1,125rem.
- **Secondaire** (`.bouton-secondaire`) : blanc, contour marine de 2px, texte marine 600 ; survol voile marine #eef2f8. Sert à photo, galerie, assistant juridique, archivage, export.
- Les deux vivent en `@layer components` : un utilitaire posé à côté a le dernier mot.
- **Focus** partout : contour 3px marine clair, décalé de 2px.

### Boutons de réponse de la checklist
*Gros, au doigt, avec le panneau.* Grille 2 colonnes puis 4 dès 768px, 64px de haut, coins 8px, contour 2px, panneau de 26px à gauche du libellé. Au repos : blanc, contour `gray-400`, texte `gray-800` 600 ; survol contour marine. Choisi (`aria-pressed`) : contour, fond et texte du sens (conforme vert, NC rouge, remarques contour orange sur #fdf3e9 avec texte #5a2b05, pas nécessaire contour `gray-600` sur `gray-100`), texte en gras. Une réponse non conforme fait apparaître la ligne « Une non-conformité sera créée à la clôture de la visite. » en rouge 13px gras, précédée du cercle barré — sans numéro, il naît côté serveur.

### Carte de point de contrôle
Blanche, coins 8px, 16–20px de marge ; trait #d5dae1 au repos, **cadre marine de 2px pour le point en cours** (premier sans réponse). En tête : numéro et base légale en légende `gray-600`, intitulé en titre de point marine. Liens de documents en pastilles grises 44px au contour `trait`.

### Bandeau d'avancement
Aplat marine collé sous la navigation : une rangée de panneaux de 16px (un par point, variante sur foncé), compteur « n / N » blanc gras 15px avec « répondus » en `blue-100`, et à droite l'état d'enregistrement dans une pastille blanche, précédé du triangle s'il y a alerte.

### Colonne « Familles de la visite »
Dès 1024px, colonne collée de 232px, fond `fond` #f8f9fa, trait `trait`, coins 8px. Chaque famille est un lien de 44px menant à son premier point, avec son compteur « répondus / total » en chiffres tabulaires ; survol blanc.

### Navigation
Barre blanche de 64px, filet `trait` en bas, collée. Logo BTP-UP à gauche (icône + wordmark, ≥ 120px de large, sans effet), bouton Retour hiérarchique. Liens marine 15px 600, 44px de haut, coins 8px, survol `gray-100`. **Onglet actif plein marine, texte blanc gras.** Logo de l'entreprise cliente à droite dès 1280px. En dessous de 768px, menu déroulant aux mêmes règles.

### Tuiles d'indicateurs (tableau de bord)
Blanches, trait #d5dae1, coins 8px, 16px de marge. Libellé `gray-600` 600 14px, icône ou panneau marine en haut à droite, chiffre 32px extra-gras marine, sous-titre 13px `gray-600`. Cliquables : contour marine au survol, lien « Voir » marine clair. **L'état d'une tuile se dit par un panneau, jamais par une teinte de fond.**

### Badges
- **Statut de NC** (`EcartStatusBadge`) : coins 6px, contour 1px, 13px 600, panneau de 14px. Ouverte rouge pâle, en correction orange pâle, à vérifier voile marine, corrigée vert pâle.
- **Badge générique** (`Badge`) : coins 6px, 13px 600, fond pâle du sens ; une visite terminée est neutre (voile marine, contour `blue-200`), pas verte.
- **Rôles** : administrateur plein marine, inspecteur contour marine, invité gris.

### Pied de page
Blanc, filet `trait` en haut, 12px `gray-600`. « **BTP-UP** · La plateforme suisse du chantier » à gauche, liens de 44px à droite.

## Do's and Don'ts

### Do:
- **Do** dire chaque état par son panneau `SigneEtat` avant toute couleur, et garder les cinq formes dans leur sens.
- **Do** poser le texte bleu nuit #001428 sur l'orange #e67e22.
- **Do** garder le fond des pages en blanc #ffffff et réserver #f8f9fa aux colonnes latérales.
- **Do** border une carte de #d5dae1 (1px) et un contrôle interactif d'au moins `gray-400` #6e7580.
- **Do** donner 44px (`--spacing-touch`, `min-h-touch`) à toute cible, 64px aux réponses de la checklist.
- **Do** écrire le texte en `gray-500` #575e68 au plus clair.
- **Do** employer les noms de marque (`marine`, `up`, `nuit`, `conforme`, `nc`, `trait`, `fond`) dans le nouveau code.
- **Do** prendre le nom de marque dans `src/lib/marque.ts` et nulle part ailleurs.

### Don't:
- **Don't** mettre du texte blanc sur l'orange (2,85:1).
- **Don't** utiliser le vert pour autre chose que la conformité, ni le rouge pour autre chose que les NC et les dangers.
- **Don't** colorer un rôle en orange.
- **Don't** teinter le fond d'une tuile pour dire un état.
- **Don't** ajouter d'ombre décorative, de dégradé ou de soulèvement au survol.
- **Don't** utiliser le gris #8C8C8C de la charte pour du texte (3,4:1).
- **Don't** mettre plus d'un bouton principal orange par écran.
- **Don't** inventer un sixième panneau d'état ou détourner une forme existante.

## Décisions ouvertes

- **L'orange porte trois sens** : l'action principale, la remarque (triangle d'avertissement, statut « en correction »), et le plan d'exécution (badge EXE #e67e22 de la comparaison PE/EXE). Non tranché.
- **Les emails, les PDF et le manuel Word** portent encore « Securionis Chantiers » ; la marque BTP-UP ne couvre que l'interface web.
- **Les écrans de comparaison de plans** gardent leurs palettes fonctionnelles (calques PE vert / EXE orange, écarts vert/rouge/jaune/bleu #002855, annotations), hors de ce système.
