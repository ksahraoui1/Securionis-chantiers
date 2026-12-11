/**
 * Ajustement automatique du calque du dessus, côté navigateur.
 *
 * Charge les deux plans **naturels** (jamais les versions recolorées : une
 * teinte éclaircit les traits, voir le piège n° 34), les apparie
 * (`apparier-plans.ts`), estime la similitude (`ajustement-calques.ts`) et la
 * traduit en largeur, position et rotation du calque du dessus. Rien n'est
 * appliqué ici : c'est à l'appelant de poser la géométrie, et de permettre de
 * revenir en arrière.
 */

import { chargerOpenCv, opencv, type Mat } from "@/lib/opencv";
import {
  chargerImage,
  convertToGrayscale,
  libererTout,
  matDepuisImage,
} from "@/lib/plan-preprocessing";
import { apparierPlans } from "./apparier-plans";
import {
  estimerAjustement,
  geometrieDepuisSimilitude,
  type GeometrieDessus,
  type ResultatAjustement,
} from "./ajustement-calques";

/** Résolution de travail : au-delà, l'appariement ralentit sans gagner en justesse. */
const LARGEUR_AJUSTEMENT = 2000;

/** Sous cette part de la page visible, l'ajustement se cale sur la zone affichée. */
const PART_PAGE_CADRAGE = 0.85;

/** Plus petit cadre accepté, en largeur de page : en deçà, trop peu de dessin. */
const CADRE_MIN = 0.08;

/** Rectangle visible du visualiseur, en unités monde. */
export interface CadreMonde {
  x: number;
  y: number;
  largeur: number;
  hauteur: number;
}

export interface ResultatAjusterPlans {
  resultat: ResultatAjustement;
  geometrie: GeometrieDessus | null;
  /** L'ajustement s'est limité à la zone affichée du plan du dessous. */
  cadre: boolean;
}

function respirer(): Promise<void> {
  return new Promise((resoudre) => setTimeout(resoudre, 0));
}

/**
 * Partie du plan du dessous que montre la vue, en pixels de l'image d'analyse,
 * ou `null` si presque toute la page est visible.
 *
 * Le plan du dessous est posé à l'origine avec une largeur de 1 : un point du
 * monde y vaut donc ses pixels divisés par la largeur de l'image.
 */
function cadreDessous(vue: CadreMonde | undefined, img: Mat) {
  if (!vue) return null;
  const rapport = img.rows / img.cols;
  const x0 = Math.max(0, vue.x);
  const y0 = Math.max(0, vue.y);
  const x1 = Math.min(1, vue.x + vue.largeur);
  const y1 = Math.min(rapport, vue.y + vue.hauteur);
  const largeur = x1 - x0;
  const hauteur = y1 - y0;
  if (largeur <= 0 || hauteur <= 0) return null;
  if (largeur * hauteur >= PART_PAGE_CADRAGE * rapport) return null;
  if (largeur < CADRE_MIN || hauteur < CADRE_MIN) return null;

  const cv = opencv();
  const px = Math.round(x0 * img.cols);
  const py = Math.round(y0 * img.cols);
  return new cv.Rect(
    px,
    py,
    Math.min(img.cols - px, Math.round(largeur * img.cols)),
    Math.min(img.rows - py, Math.round(hauteur * img.cols))
  );
}

export async function ajusterPlans(
  urlDessous: string,
  urlDessus: string,
  vue?: CadreMonde
): Promise<ResultatAjusterPlans> {
  await chargerOpenCv();
  const [imageDessous, imageDessus] = await Promise.all([
    chargerImage(urlDessous),
    chargerImage(urlDessus),
  ]);
  await respirer();

  let couleurDessous: Mat | null = null;
  let couleurDessus: Mat | null = null;
  let grisDessous: Mat | null = null;
  let grisDessus: Mat | null = null;
  try {
    couleurDessous = matDepuisImage(imageDessous, LARGEUR_AJUSTEMENT);
    couleurDessus = matDepuisImage(imageDessus, LARGEUR_AJUSTEMENT);
    grisDessous = convertToGrayscale(couleurDessous);
    grisDessus = convertToGrayscale(couleurDessus);

    const cadre = cadreDessous(vue, grisDessous);
    const paires = apparierPlans(grisDessous, grisDessus, cadre ?? undefined);
    await respirer();

    const resultat = estimerAjustement(paires);
    const geometrie = resultat.ok
      ? geometrieDepuisSimilitude(
          resultat.ajustement.similitude,
          imageDessus.naturalHeight / imageDessus.naturalWidth
        )
      : null;
    return { resultat, geometrie, cadre: cadre !== null };
  } finally {
    libererTout(couleurDessous, couleurDessus, grisDessous, grisDessus);
  }
}
