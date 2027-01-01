/** Règles d'écran de la saisie d'une visite — logique pure, sans React. */

/**
 * Points remplis (remarque ou photo) mais sans réponse, dans l'ordre de la
 * visite : rien de cela ne partirait à la clôture.
 */
export function sansReponse(
  ids: string[],
  valeurs: (id: string) => string,
  aDuContenu: ReadonlySet<string>,
): string[] {
  return ids.filter((id) => aDuContenu.has(id) && !valeurs(id));
}

/** Un point sans suite à donner se replie ; une NC ou une remarque reste ouverte. */
export function estRepliable(valeur: string): boolean {
  return valeur === "conforme" || valeur === "pas_necessaire";
}

/** Prochain point sans réponse après `apres`, en revenant au début de la visite. */
export function pointSuivant(
  ids: string[],
  valeurs: (id: string) => string,
  apres: string | null,
): string | null {
  const depart = apres === null ? 0 : ids.indexOf(apres) + 1;
  const tour = [...ids.slice(depart), ...ids.slice(0, depart)];
  return tour.find((id) => !valeurs(id)) ?? null;
}

/**
 * Filtre « À traiter » : `filtre` est figé à l'activation, pour qu'un point
 * auquel on vient de répondre reste sous les yeux tant qu'on y écrit.
 */
export function estAffiche(
  id: string,
  filtre: ReadonlySet<string> | null,
  valeurs: (id: string) => string,
): boolean {
  return filtre === null || filtre.has(id) || !valeurs(id);
}

/** D'un lot choisi dans la galerie, ce qui tient encore sur le point. */
export function lotAccepte<T>(fichiers: T[], dejaPresentes: number, max: number): { gardes: T[]; refuses: number } {
  const gardes = fichiers.slice(0, Math.max(0, max - dejaPresentes));
  return { gardes, refuses: fichiers.length - gardes.length };
}
