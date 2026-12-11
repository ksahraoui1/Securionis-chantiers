/**
 * Ajustement automatique du calque du dessus — **logique pure**.
 *
 * Reçoit des paires de points appariés entre les deux plans (voir
 * `apparier-plans.ts`) et en tire la **similitude** — échelle, rotation,
 * translation — qui pose le calque du dessus sur celui du dessous. Ni React, ni
 * OpenSeadragon, ni OpenCV : tout ici se vérifie sans navigateur.
 *
 * Pourquoi une similitude et pas l'homographie de `alignPlans()` : le
 * visualiseur ne sait appliquer à un calque qu'une largeur, une position et une
 * rotation. Une homographie (perspective, cisaillement) ne pourrait pas y être
 * reportée, et l'utilisateur ne pourrait pas la reprendre à la main avec les
 * réglages existants. Deux plans du même ouvrage diffèrent d'ailleurs par
 * l'échelle, l'orientation et la mise en page, pas par la perspective.
 *
 * Repères :
 * - plan du **dessous** : unités monde OpenSeadragon, le plan fait 1 de large et
 *   son coin supérieur gauche est à l'origine — un point vaut donc ses pixels
 *   divisés par la largeur de l'image ;
 * - plan du **dessus** : même convention, dans son propre repère (pixels divisés
 *   par sa largeur), avant tout recalage.
 */

import {
  bornerEchelle,
  bornerRotation,
  ECHELLE_MAX,
  ECHELLE_MIN,
  type Point,
} from "@/components/chantier/comparaison/geometrie-calques";

export interface Paire {
  /** Point du plan du dessus, dans son propre repère. */
  dessus: Point;
  /** Point correspondant du plan du dessous, en unités monde. */
  dessous: Point;
}

/** `monde = k·R(θ)·dessus + t`. */
export interface Similitude {
  echelle: number;
  /** Radians, sens horaire à l'écran (axe y vers le bas). */
  angle: number;
  tx: number;
  ty: number;
}

export interface Ajustement {
  similitude: Similitude;
  /** Paires compatibles avec la similitude retenue. */
  concordants: number;
  /** Paires examinées. */
  total: number;
  /** Écart médian des concordants, en unités monde (largeur du plan = 1). */
  residu: number;
  /**
   * Une seconde position, nettement différente, est presque aussi bien
   * soutenue : c'est le cas d'une feuille portant plusieurs dessins semblables
   * (rez et étage, deux bâtiments). L'ajustement est appliqué, mais il faut le
   * dire, et proposer de zoomer sur un seul dessin.
   */
  ambigu: boolean;
  confiance: "elevee" | "moyenne" | "faible";
}

export type ResultatAjustement =
  | { ok: true; ajustement: Ajustement }
  | { ok: false; raison: string; concordants: number };

/** Ce qu'il faut poser sur le calque du dessus (cf. `ReglagesCalque`). */
export interface GeometrieDessus {
  largeur: number;
  position: Point;
  rotation: number;
}

/**
 * Tolérance d'une paire concordante : 0,4 % de la largeur du plan du dessous.
 * Sur une feuille de 2000 px d'analyse, 8 px — l'épaisseur d'un mur.
 */
export const TOLERANCE_CONCORDANCE = 0.004;

/**
 * En dessous, on refuse de conclure : un hasard sur des motifs répétés suffit.
 *
 * Le seuil est aussi **relatif au nombre de paires** — mesuré sur 4 000 paires :
 * deux plans sans rapport réunissent jusqu'à 16 concordants par pur hasard
 * (motifs répétés), deux versions d'un même plan entre 195 et 575, quelles que
 * soient l'échelle (0,5 à 2) et la rotation (jusqu'à 90°). Plus on examine de
 * paires, plus le hasard peut en aligner.
 */
export const CONCORDANTS_MIN = 25;
export const PART_CONCORDANTS_MIN = 0.01;

const CONCORDANTS_CONFIANCE_ELEVEE = 100;
const CONCORDANTS_CONFIANCE_MOYENNE = 60;

/** Seconde position « presque aussi bien soutenue » : au moins ce rapport. */
const RAPPORT_AMBIGUITE = 0.5;

const ITERATIONS = 3000;

/** Générateur déterministe (mulberry32) : un même jeu de paires donne toujours
 *  le même ajustement, et les tests ne dépendent pas du hasard. */
function generateur(graine: number) {
  let a = graine >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function appliquerSimilitude(s: Similitude, p: Point): Point {
  const c = Math.cos(s.angle);
  const n = Math.sin(s.angle);
  return {
    x: s.echelle * (c * p.x - n * p.y) + s.tx,
    y: s.echelle * (n * p.x + c * p.y) + s.ty,
  };
}

/** Similitude exacte passant par deux paires, ou `null` si dégénérée. */
function depuisDeuxPaires(a: Paire, b: Paire): Similitude | null {
  const dx1 = b.dessus.x - a.dessus.x;
  const dy1 = b.dessus.y - a.dessus.y;
  const dx2 = b.dessous.x - a.dessous.x;
  const dy2 = b.dessous.y - a.dessous.y;
  const l1 = Math.hypot(dx1, dy1);
  const l2 = Math.hypot(dx2, dy2);
  // Deux points trop proches : l'angle et l'échelle seraient dominés par le bruit.
  if (l1 < 0.02 || l2 < 0.02) return null;

  const echelle = l2 / l1;
  const angle = Math.atan2(dy2, dx2) - Math.atan2(dy1, dx1);
  const c = Math.cos(angle);
  const n = Math.sin(angle);
  return {
    echelle,
    angle,
    tx: a.dessous.x - echelle * (c * a.dessus.x - n * a.dessus.y),
    ty: a.dessous.y - echelle * (n * a.dessus.x + c * a.dessus.y),
  };
}

/**
 * Similitude des moindres carrés sur un ensemble de paires (Umeyama, en
 * nombres complexes : `dessous ≈ s·dessus + t` avec `s = k·e^{iθ}`).
 */
export function similitudeMoindresCarres(paires: Paire[]): Similitude | null {
  const n = paires.length;
  if (n < 2) return null;
  let mx = 0, my = 0, ux = 0, uy = 0;
  for (const p of paires) {
    mx += p.dessus.x; my += p.dessus.y;
    ux += p.dessous.x; uy += p.dessous.y;
  }
  mx /= n; my /= n; ux /= n; uy /= n;

  let re = 0, im = 0, norme = 0;
  for (const p of paires) {
    const ax = p.dessus.x - mx, ay = p.dessus.y - my;
    const bx = p.dessous.x - ux, by = p.dessous.y - uy;
    // conj(a)·b
    re += ax * bx + ay * by;
    im += ax * by - ay * bx;
    norme += ax * ax + ay * ay;
  }
  if (norme === 0) return null;
  const sr = re / norme;
  const si = im / norme;
  return {
    echelle: Math.hypot(sr, si),
    angle: Math.atan2(si, sr),
    tx: ux - (sr * mx - si * my),
    ty: uy - (si * mx + sr * my),
  };
}

function ecart(s: Similitude, p: Paire): number {
  const q = appliquerSimilitude(s, p.dessus);
  return Math.hypot(q.x - p.dessous.x, q.y - p.dessous.y);
}

function concordantes(s: Similitude, paires: Paire[], tolerance: number): Paire[] {
  return paires.filter((p) => ecart(s, p) <= tolerance);
}

/** RANSAC à deux points, puis affinage par moindres carrés sur les concordants. */
function meilleureSimilitude(
  paires: Paire[],
  tolerance: number,
  graine: number
): { similitude: Similitude; concordants: Paire[] } | null {
  if (paires.length < 2) return null;
  const hasard = generateur(graine);
  let meilleure: Similitude | null = null;
  let meilleurScore = 0;

  for (let i = 0; i < ITERATIONS; i += 1) {
    const a = paires[Math.floor(hasard() * paires.length)];
    const b = paires[Math.floor(hasard() * paires.length)];
    if (a === b) continue;
    const s = depuisDeuxPaires(a, b);
    // Hors des bornes de l'interface : inapplicable, inutile de la compter.
    if (!s || s.echelle < ECHELLE_MIN || s.echelle > ECHELLE_MAX) continue;
    let score = 0;
    for (const p of paires) if (ecart(s, p) <= tolerance) score += 1;
    if (score > meilleurScore) {
      meilleurScore = score;
      meilleure = s;
    }
  }
  if (!meilleure) return null;

  // Deux passes d'affinage : les concordants de l'estimation affinée sont
  // souvent un peu plus nombreux que ceux du tirage.
  let similitude = meilleure;
  let retenues = concordantes(similitude, paires, tolerance);
  for (let passe = 0; passe < 2; passe += 1) {
    const affinee = similitudeMoindresCarres(retenues);
    if (!affinee) break;
    const suivantes = concordantes(affinee, paires, tolerance);
    if (suivantes.length < retenues.length) break;
    similitude = affinee;
    retenues = suivantes;
  }
  return { similitude, concordants: retenues };
}

function differentes(a: Similitude, b: Similitude): boolean {
  const angle = Math.abs(Math.atan2(Math.sin(a.angle - b.angle), Math.cos(a.angle - b.angle)));
  return (
    Math.hypot(a.tx - b.tx, a.ty - b.ty) > 0.05 ||
    Math.abs(Math.log(a.echelle / b.echelle)) > 0.1 ||
    angle > (5 * Math.PI) / 180
  );
}

/**
 * Cherche la similitude qui pose le plan du dessus sur celui du dessous.
 *
 * Refuse de conclure sous `CONCORDANTS_MIN` paires concordantes plutôt que de
 * poser un recalage faux : l'utilisateur garde alors la main, ce qui vaut mieux
 * qu'un calque déplacé au hasard.
 */
export function estimerAjustement(
  paires: Paire[],
  options: { tolerance?: number; graine?: number } = {}
): ResultatAjustement {
  const tolerance = options.tolerance ?? TOLERANCE_CONCORDANCE;
  const graine = options.graine ?? 0x5ec0;

  const minimum = Math.max(CONCORDANTS_MIN, Math.ceil(PART_CONCORDANTS_MIN * paires.length));
  const premiere = meilleureSimilitude(paires, tolerance, graine);
  if (!premiere || premiere.concordants.length < minimum) {
    return {
      ok: false,
      concordants: premiere?.concordants.length ?? 0,
      raison:
        "trop peu de points communs entre les deux plans — zoomez sur un même dessin dans les deux calques, ou recalez à la main",
    };
  }

  const restantes = paires.filter((p) => !premiere.concordants.includes(p));
  const seconde = meilleureSimilitude(restantes, tolerance, graine + 1);
  const ambigu =
    !!seconde &&
    seconde.concordants.length >= minimum &&
    seconde.concordants.length >= RAPPORT_AMBIGUITE * premiere.concordants.length &&
    differentes(premiere.similitude, seconde.similitude);

  const ecarts = premiere.concordants
    .map((p) => ecart(premiere.similitude, p))
    .sort((a, b) => a - b);
  const n = premiere.concordants.length;

  return {
    ok: true,
    ajustement: {
      similitude: premiere.similitude,
      concordants: n,
      total: paires.length,
      residu: ecarts[Math.floor(ecarts.length / 2)],
      ambigu,
      confiance: ambigu
        ? "faible"
        : n >= CONCORDANTS_CONFIANCE_ELEVEE
          ? "elevee"
          : n >= CONCORDANTS_CONFIANCE_MOYENNE
            ? "moyenne"
            : "faible",
    },
  };
}

/**
 * Traduit la similitude en largeur, position et rotation du calque du dessus.
 *
 * OpenSeadragon pose le calque à `position` (coin supérieur gauche des bornes
 * non tournées), lui donne `largeur`, puis le fait pivoter autour du **centre**
 * de ces bornes. Un point `x` du calque (dans son repère, largeur 1) atterrit
 * donc en `p + k·m + R·(k·x − k·m)`, où `m = (½, rapport/2)` est son centre et
 * `rapport` le rapport hauteur/largeur de l'image. En identifiant avec
 * `k·R·x + t` : `p = t − k·(I − R)·m`.
 */
export function geometrieDepuisSimilitude(
  s: Similitude,
  rapportHauteurDessus: number
): GeometrieDessus {
  const k = bornerEchelle(s.echelle);
  // L'angle effectivement appliqué est celui de l'interface, arrondi au
  // dixième de degré : la position est calculée avec lui, pas avec l'angle brut.
  // Ramené dans ]-180, 180] : une différence de deux `atan2` peut en sortir.
  const brut = (Math.atan2(Math.sin(s.angle), Math.cos(s.angle)) * 180) / Math.PI;
  // `+ 0` efface le zéro négatif, qui s'afficherait « -0° ».
  const rotation = bornerRotation(brut) + 0;
  const angle = (rotation * Math.PI) / 180;
  const c = Math.cos(angle);
  const n = Math.sin(angle);
  const mx = 0.5;
  const my = rapportHauteurDessus / 2;
  // (I − R)·m
  const ix = mx - (c * mx - n * my);
  const iy = my - (n * mx + c * my);
  return {
    largeur: k,
    position: { x: s.tx - k * ix, y: s.ty - k * iy },
    rotation,
  };
}
