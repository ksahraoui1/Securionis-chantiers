---
version: 1
slug: "rd-chantiers-id-visites-visiteid-page-tsx-9f95365e"
primary_target: "src/app/(dashboard)/chantiers/[id]/visites/[visiteId]/page.tsx"
related_targets: []
---

# Surface brief — toute l'application (première surface : checklist de visite)

Scope: refonte de toute l'application authentifiée (33 pages), première surface la checklist d'une visite sur tablette.
Mode: Operate.
Audience: inspecteur SST sur chantier, tablette, gants, plein soleil, réseau instable (voir PRODUCT.md).
Job: répondre à chaque point de contrôle, prouver par photo, voir l'avancement et l'état hors ligne d'un coup d'œil.
Constraints: charte BTP-UP (marine #002855, orange #E67E22, Inter, rouge #B41E1E réservé aux NC) ; cibles 44 px minimum ; CSP sans domaine tiers (police auto-hébergée) ; rien de moins lisible au soleil ; rien de décoratif.
Translations of the charter (named): bouton primaire texte bleu nuit #001428 sur orange (6,5:1) au lieu du blanc (2,85:1) ; légendes #4A4A4A au lieu de #8C8C8C (3,4:1).
Open decisions: orange porte à la fois l'action, la remarque et le plan EXE ; textes de marque des emails et PDF non repris dans cette passe.

## Direction contract

THESIS: L'état d'un constat se lit comme un panneau de sécurité de chantier : sa forme dit son sens avant sa couleur. Refuse le tableau de bord SaaS gris-bleu à pastilles colorées, où l'état n'existe que par la couleur.

OWN-WORLD: Fond blanc franc, coquille marine #002855 (bandeau de contexte), orange #E67E22 pour l'action et l'avertissement, vert #2E7D32 et rouge #B41E1E réservés à l'état. Quatre glyphes d'état, toujours identiques : carré vert coché (conforme), cercle rouge barré (non-conforme), triangle orange (remarque, attention), carré vide gris (sans objet / sans réponse). Inter, graisses 500 à 800, chiffres tabulaires. Bordures nettes, coins 8 px, aucune ombre décorative.

STORY: L'inspecteur sait où il en est (rangée de panneaux, 8 / 11), si quelque chose attend le réseau, répond au doigt sur de grands boutons à pictogramme, joint une photo, voit la NC qui naîtra, puis passe au point suivant déjà en vue. Ailleurs dans l'app, les mêmes glyphes marquent NC, visites et chantiers.

FIRST VIEWPORT: En-tête blanc 60 px, logo BTP-UP à gauche, navigation marine. Bandeau marine : chantier et visite à gauche, rangée de panneaux d'état et compteur tabulaire au centre-droit, pastille hors ligne à droite. Familles à gauche (232 px), point en cours encadré de marine 2 px, quatre boutons de 64 px à glyphe, remarque et photo, point suivant en dessous. Action primaire (clôturer) en orange, texte bleu nuit.

FORM: Signalisation de chantier (ISO 7010), grounded list position 5 of 7, seed:58478d0e7e88b9fa. Raises: numéros d'identité visibles (Saville) ; actions destructrices isolées (console) ; point suivant en attente (flux vertical) ; une seule échelle de composants (planches botaniques).

FINISH: "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
