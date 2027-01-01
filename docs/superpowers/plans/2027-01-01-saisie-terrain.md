# Saisie sur le terrain (lots 1 et 2) — plan de réalisation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ne plus perdre de saisie pendant une visite et la remplir avec moins de gestes.

**Architecture:** Les règles vont dans deux modules purs (`src/lib/visites/brouillons.ts`, `saisie.ts`) testés avec `node --test` ; les composants de `src/components/visite/` les appliquent. Brouillons en `localStorage`, dans le périmètre du compte.

**Tech Stack:** Next.js 16, React 19, TypeScript, Tailwind 4, `tests/load-ts.cjs`.

**Spec:** [docs/superpowers/specs/2027-01-01-saisie-terrain-design.md](../specs/2027-01-01-saisie-terrain-design.md)

## Global Constraints

- Aucune migration ; synchronisation, clôture serveur, archives et PDF inchangés.
- Clé des brouillons : `offlinePreferenceKey(scope, "visite-brouillon-<visiteId>")`.
- Cibles tactiles d'au moins 44 px (`min-h-touch`, `min-w-touch`).
- Charte : formes de `SigneEtat` inchangées, orange réservé à l'action principale et à l'attention.
- Repli et filtre masquent avec `hidden`, ils ne démontent jamais un `ChecklistItem`.
- Ne pas indexer `public/vendor/opencv/opencv_js.wasm` ni les deux fichiers non suivis de `docs/`.
- Branche `feat/saisie-terrain`.

## Review Focus

1. Stockage plein ou interdit : la frappe continue, le point dit que le texte n'est pas conservé (tâche 1).
2. Brouillon illisible ou d'une autre forme : ignoré, jamais d'écran d'erreur (tâche 1).
3. Filtre « À traiter » : un point auquel on vient de répondre reste affiché, on y écrit encore (tâche 3).
4. Frappe pendant la compression d'une photo : la remarque récente n'est pas écrasée (tâche 5, recette).
5. Lot de photos dépassant 10 ou contenant un fichier refusé : les autres sont gardées (tâche 5).

---

### Task 1: Brouillons et saisies sans réponse

**Files:**
- Create: `src/lib/visites/brouillons.ts`, `tests/saisie-brouillons.test.cjs`

**Interfaces — Produces:**
- `type Brouillon = { remarques: Record<string,string>; renseignements: string; remarquesGenerales: string; delais: Record<string,string> }` (`remarques` par id de point, `delais` par `reponse_id`)
- `type Stockage = Pick<Storage, "getItem" | "setItem" | "removeItem">`
- `lireBrouillon(stockage: Stockage, cle: string): Brouillon`
- `modifierBrouillon(stockage: Stockage, cle: string, changer: (b: Brouillon) => Brouillon): boolean` (`false` si l'écriture échoue ; retire la clé si tout est vide)
- `retirerRemarque(b: Brouillon, pointId: string): Brouillon`
- `effacerBrouillon(stockage: Stockage, cle: string): void`

- [ ] **Step 1: Écrire les tests**

```js
const test=require('node:test');const assert=require('node:assert/strict');const load=require('./load-ts.cjs');
const B=load('src/lib/visites/brouillons.ts');
const memoire=()=>{const m=new Map();return{m,getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};};
const VIDE={remarques:{},renseignements:'',remarquesGenerales:'',delais:{}};

test('Brouillon relu à l’identique, clé retirée quand tout est vide',()=>{
 const s=memoire();
 assert.equal(B.modifierBrouillon(s,'k',b=>({...b,remarques:{p1:'garde-corps absent'}})),true);
 assert.equal(B.lireBrouillon(s,'k').remarques.p1,'garde-corps absent');
 B.modifierBrouillon(s,'k',b=>B.retirerRemarque(b,'p1'));
 assert.equal(s.m.has('k'),false);
});
test('Brouillon illisible ou mal formé : vide, sans exception',()=>{
 for(const brut of ['{','null','[]','"x"','{"remarques":3,"delais":{"a":1}}']){
  const s=memoire();s.setItem('k',brut);
  assert.deepEqual(B.lireBrouillon(s,'k'),VIDE);
 }
});
test('Stockage refusé : false, sans exception',()=>{
 const s={getItem(){throw new Error('x');},setItem(){throw new Error('quota');},removeItem(){throw new Error('x');}};
 assert.deepEqual(B.lireBrouillon(s,'k'),VIDE);
 assert.equal(B.modifierBrouillon(s,'k',b=>({...b,renseignements:'M. Rey'})),false);
 assert.doesNotThrow(()=>B.effacerBrouillon(s,'k'));
});
```

- [ ] **Step 2:** `node --test tests/saisie-brouillons.test.cjs` → échec (module absent).
- [ ] **Step 3:** Implémenter le module. Chaque champ lu est validé séparément (chaîne, ou objet de chaînes).
- [ ] **Step 4:** Même commande → 3 tests réussis.
- [ ] **Step 5:** `git commit -m "feat(saisie): brouillons de visite sur l'appareil"`

### Task 2: Brancher les brouillons et arrêter une clôture incomplète

**Files:**
- Modify: `src/hooks/use-autosave.ts`, `src/components/visite/checklist-item.tsx`, `src/components/visite/checklist-form.tsx`, `src/app/(dashboard)/chantiers/[id]/visites/[visiteId]/visite-en-cours.tsx`
- Create: `src/lib/visites/saisie.ts`, `tests/saisie-regles.test.cjs`

**Interfaces:**
- Consumes: tâche 1.
- Produces: `sansReponse(ids: string[], valeurs: (id: string) => string, aDuContenu: ReadonlySet<string>): string[]` (ordre de la visite) ; `save()` rend `Promise<boolean>` (`true` dès que la saisie est écrite localement, copie de récupération comprise).
- `ChecklistItem` reçoit `brouillonRemarque?: string`, `onBrouillon(pointId: string, remarque: string): boolean`, `onContenuSansReponse(pointId: string, present: boolean): void`.

- [ ] **Step 1: Test**

```js
const test=require('node:test');const assert=require('node:assert/strict');const load=require('./load-ts.cjs');
const S=load('src/lib/visites/saisie.ts');
const v={a:'conforme',b:'',c:''};const val=id=>v[id]??'';
test('Saisies sans réponse : seuls les points remplis et non répondus, dans l’ordre',()=>{
 assert.deepEqual(S.sansReponse(['a','b','c'],val,new Set(['c','a','b'])),['b','c']);
 assert.deepEqual(S.sansReponse(['a','b','c'],val,new Set(['a'])),[]);
});
```

- [ ] **Step 2:** `node --test tests/saisie-regles.test.cjs` → échec ; implémenter ; → réussi.
- [ ] **Step 3:** `ChecklistItem` : remarque initiale = `initialRemarque` de la réponse, sinon `brouillonRemarque`. Sans valeur, chaque frappe appelle `onBrouillon` et affiche « Choisissez une réponse pour enregistrer » (ou « Non conservé sur cet appareil » si `false`). Un effet signale `onContenuSansReponse` quand `!valeur && (remarque.trim() || photos.length)`.
- [ ] **Step 4:** `ChecklistForm` : le brouillon d'un point n'est retiré qu'après `save()` à `true`, ou au chargement si une réponse existe. « Valider la visite » : si `sansReponse` n'est pas vide, ne pas appeler `onValidate`, afficher « Choisissez une réponse pour : Point 3, Point 7 » et défiler au premier.
- [ ] **Step 5:** `VisiteEnCours` : `renseignementsPar` et `remarquesGenerales` initialisés depuis le brouillon (lecture à l'initialisation de l'état : l'arbre n'est rendu que côté navigateur, voir `offline-provider.tsx`) et écrits à chaque frappe ; délai saisi écrit dans `delais[reponse_id]` et préféré au délai rendu par `preparerCloture`. `effacerBrouillon` après le succès d'`envoyerCloture`, jamais sur erreur.
- [ ] **Step 6:** `npx tsc --noEmit && npm run test:security` → tout réussit. Commit `feat(saisie): aucune remarque ni champ de visite perdu`.

### Task 3: Ordre, filtre, point suivant, repli

**Files:**
- Modify: `src/lib/visites/saisie.ts`, `tests/saisie-regles.test.cjs`, `checklist-form.tsx`, `checklist-item.tsx`, `bandeau-avancement.tsx`

**Interfaces:**
- Consumes: `grouperParCategorie`, `familleDuPoint` de `src/lib/visites/selection-points.ts` (ajouter `categories(libelle)` à `SELECT_POINT_CHECKLIST`).
- Produces: `estRepliable(valeur: string): boolean` ; `pointSuivant(ids: string[], valeurs, apres: string | null): string | null` ; `estAffiche(id: string, filtre: ReadonlySet<string> | null, valeurs): boolean`.

- [ ] **Step 1: Ajouter les tests**

```js
test('Repli : conforme et pas nécessaire seulement',()=>{
 assert.deepEqual(['conforme','pas_necessaire','non_conforme','remarques',''].map(S.estRepliable),[true,true,false,false,false]);
});
test('Point suivant : le prochain sans réponse, en revenant au début',()=>{
 assert.equal(S.pointSuivant(['b','a','c'],val,null),'b');
 assert.equal(S.pointSuivant(['b','a','c'],val,'b'),'c');
 assert.equal(S.pointSuivant(['b','a','c'],val,'c'),'b');
 assert.equal(S.pointSuivant(['a'],val,null),null);
});
test('À traiter : un point répondu après l’activation reste affiché',()=>{
 assert.equal(S.estAffiche('a',null,val),true);
 assert.equal(S.estAffiche('a',new Set(['a']),val),true);
 assert.equal(S.estAffiche('a',new Set(['b']),val),false);
 assert.equal(S.estAffiche('c',new Set(['b']),val),true);
});
```

- [ ] **Step 2:** Échec, implémentation, réussite (`node --test tests/saisie-regles.test.cjs`).
- [ ] **Step 3:** `ChecklistForm` affiche `grouperParCategorie(points).flatMap(g => g.points)`, avec un intertitre « Famille · Catégorie » par groupe. La numérotation suit cet ordre ; un point ajouté se range dans son groupe.
- [ ] **Step 4:** `BandeauAvancement` : bascule « À traiter » (l'ensemble des points sans réponse est figé à l'activation) et bouton « Point suivant » (désactivé si `null`). Le bouton replie les points repliables, puis défile après le rendu.
- [ ] **Step 5:** Repli : état `Set<string>` dans le formulaire, initialisé avec les réponses reprises repliables. Replié, `ChecklistItem` montre une ligne-bouton (signe, « Point n », intitulé) et masque le reste avec `hidden`.
- [ ] **Step 6:** `FamillesVisite` : sous `lg`, rangée de pastilles à défilement horizontal, sans débordement de page. Un lien vers un point replié ou filtré le rouvre et désactive le filtre.
- [ ] **Step 7:** `npx tsc --noEmit && npm run lint && npm run test:security`. Commit `feat(saisie): tournée ordonnée, filtre et repli`.

Choix propre au plan : le repli n'a lieu qu'avec « Point suivant » et à la réouverture, pour que l'écran ne saute pas sous le doigt.

### Task 4: Délais en un toucher

**Files:** Modify `visite-en-cours.tsx`

- [ ] **Step 1:** Sous le libellé « Délai de correction », trois boutons `type="button"` « Immédiat », « 7 jours », « 30 jours » qui remplissent le champ (et `delais[reponse_id]`) ; `aria-pressed` sur la valeur courante.
- [ ] **Step 2:** `npx tsc --noEmit`. Commit `feat(saisie): délais en un toucher`.

### Task 5: Photos

**Files:**
- Modify: `src/hooks/use-photo-upload.ts`, `photo-capture.tsx`, `checklist-item.tsx`, `src/lib/visites/saisie.ts`, `tests/saisie-regles.test.cjs`

**Interfaces — Produces:**
- `lotAccepte<T>(fichiers: T[], dejaPresentes: number, max: number): { gardes: T[]; refuses: number }`
- `usePhotoUpload().ajouterPhotos(fichiers: File[]): Promise<string[]>` remplace `uploadPhoto` ; `PhotoCapture.onCapture(fichiers: File[])`.

- [ ] **Step 1: Test**

```js
test('Lot de photos : on garde ce qui tient dans la limite',()=>{
 assert.deepEqual(S.lotAccepte([1,2,3],8,10),{gardes:[1,2],refuses:1});
 assert.deepEqual(S.lotAccepte([1],10,10),{gardes:[],refuses:1});
 assert.deepEqual(S.lotAccepte([1,2],0,10),{gardes:[1,2],refuses:0});
});
```

- [ ] **Step 2:** Échec, implémentation, réussite.
- [ ] **Step 3:** `ajouterPhotos` traite les fichiers un à un ; un fichier refusé ou en échec laisse passer les suivants ; le message dit combien n'ont pas été ajoutées.
- [ ] **Step 4:** `ChecklistItem` émet avec la valeur, la remarque et les photos **courantes** (refs), pas celles capturées avant l'attente.
- [ ] **Step 5:** `PhotoCapture` : plus d'annotateur automatique ni de troisième champ fichier inutilisé ; `multiple` sur la galerie ; sous chaque vignette « Annoter » et « Supprimer » de 44 px toujours visibles ; `confirm("Supprimer cette photo ?")`. Vignettes en 2 colonnes sur téléphone pour loger les boutons.
- [ ] **Step 6:** `npx tsc --noEmit && npm run lint && npm run test:security`. Commit `feat(saisie): photos en moins de gestes`.

### Task 6: Recette et livraison

- [ ] **Step 1:** `npm run build` réussit.
- [ ] **Step 2:** Recette sur le build (`prod-local`) à 375 et 820 px, sur une visite fictive, après connexion **par vous** dans le navigateur intégré : remarque sans réponse puis rechargement ; champs de visite puis rechargement ; clôture incomplète refusée ; filtre, point suivant, repli ; 3 photos d'un coup, frappe pendant l'envoi ; suppression confirmée ; aucun débordement horizontal. Ce qui n'a pas pu être essayé est dit.
- [ ] **Step 3:** `docs/FEATURES.md` §57 et paragraphe dans les deux `CLAUDE.md` (brouillons, masquer sans démonter).
- [ ] **Step 4:** Pousser, ouvrir la PR, attendre la CI, fusionner, mettre à jour le VPS avec image de retour arrière, vérifier en production (instruction de livraison du propriétaire).
