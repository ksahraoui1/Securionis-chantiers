/**
 * Appariement de points entre les deux plans, pour l'ajustement automatique.
 *
 * Fournit les paires que `estimerAjustement()` transforme en similitude.
 * ORB repère des points d'intérêt sur chaque plan, un appariement en force brute
 * à contrôle croisé les met en regard. La plupart des paires sont fausses — les
 * plans sont faits de motifs répétés — et c'est voulu : le tri se fait ensuite
 * par RANSAC, qui ne retient que celles qui s'accordent sur une même similitude.
 *
 * ⚠️ **Pas de contrôle croisé, pas de restriction aux murs** — mesuré sur un
 * plan synthétique transformé (échelle 0,62, rotation 7°) : avec contrôle
 * croisé et détection limitée aux murs, 9 paires justes sur 204, trop peu pour
 * conclure ; sans les deux, 572 justes sur 4 000. Les coins de murs se
 * ressemblent tous, c'est le mobilier, les hachures et les ouvertures qui
 * portent des descripteurs distinctifs. Le cartouche et les textes, eux,
 * produisent des paires fausses, que RANSAC écarte.
 */

import { opencv, type Mat, type Rect } from "@/lib/opencv";
import { libererTout } from "@/lib/plan-preprocessing";
import type { Paire } from "./ajustement-calques";

/** Points d'intérêt cherchés par plan. */
const NB_POINTS = 4000;

/**
 * Apparie le plan du dessus avec le plan du dessous.
 *
 * Les deux images sont en niveaux de gris. `cadreDessous`, en pixels de
 * `dessous`, restreint la recherche à une partie du plan du dessous — celle que
 * l'utilisateur regarde — sans quoi une feuille portant le rez et l'étage
 * laisserait l'algorithme hésiter entre les deux. Le plan du dessus est toujours
 * examiné en entier : on ne sait pas encore où s'y trouve le dessin cherché.
 *
 * Les paires sont rendues dans les repères de `estimerAjustement()` : pixels
 * divisés par la largeur de chaque image, en tenant compte du cadre.
 */
export function apparierPlans(dessous: Mat, dessus: Mat, cadreDessous?: Rect): Paire[] {
  const cv = opencv();

  const regionDessous = cadreDessous ? dessous.roi(cadreDessous) : dessous.clone();
  const origine = cadreDessous ? { x: cadreDessous.x, y: cadreDessous.y } : { x: 0, y: 0 };

  const orb = new cv.ORB(NB_POINTS);
  const pointsDessous = new cv.KeyPointVector();
  const pointsDessus = new cv.KeyPointVector();
  const descripteursDessous = new cv.Mat();
  const descripteursDessus = new cv.Mat();
  const appariement = new cv.BFMatcher(cv.NORM_HAMMING, false);
  const correspondances = new cv.DMatchVector();
  const vide = new cv.Mat();

  try {
    orb.detectAndCompute(regionDessous, vide, pointsDessous, descripteursDessous);
    orb.detectAndCompute(dessus, vide, pointsDessus, descripteursDessus);
    if (descripteursDessous.empty() || descripteursDessus.empty()) return [];

    appariement.match(descripteursDessus, descripteursDessous, correspondances);

    const retenues: { distance: number; dessus: number; dessous: number }[] = [];
    for (let i = 0; i < correspondances.size(); i += 1) {
      const c = correspondances.get(i);
      retenues.push({ distance: c.distance, dessus: c.queryIdx, dessous: c.trainIdx });
    }
    return retenues.map((c) => {
      const pDessus = pointsDessus.get(c.dessus).pt;
      const pDessous = pointsDessous.get(c.dessous).pt;
      return {
        dessus: { x: pDessus.x / dessus.cols, y: pDessus.y / dessus.cols },
        dessous: {
          x: (pDessous.x + origine.x) / dessous.cols,
          y: (pDessous.y + origine.y) / dessous.cols,
        },
      };
    });
  } finally {
    libererTout(
      regionDessous,
      orb,
      pointsDessous,
      pointsDessus,
      descripteursDessous,
      descripteursDessus,
      appariement,
      correspondances,
      vide
    );
  }
}
