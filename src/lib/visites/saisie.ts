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
