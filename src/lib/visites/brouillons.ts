/**
 * Saisies d'une visite que la file hors ligne ne porte pas encore : remarque
 * écrite avant la réponse, champs de visite et délais de correction.
 *
 * La clé vient de `offlinePreferenceKey` : les brouillons restent liés au
 * compte et à l'entreprise.
 */

export type Brouillon = {
  /** Remarques sans réponse, par identifiant de point. */
  remarques: Record<string, string>;
  renseignements: string;
  remarquesGenerales: string;
  /** Délais de correction, par `reponse_id`. */
  delais: Record<string, string>;
};

export type Stockage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function texte(valeur: unknown): string {
  return typeof valeur === "string" ? valeur : "";
}

function textes(valeur: unknown): Record<string, string> {
  if (!valeur || typeof valeur !== "object" || Array.isArray(valeur)) return {};
  return Object.fromEntries(
    Object.entries(valeur).filter((e): e is [string, string] => typeof e[1] === "string" && e[1] !== ""),
  );
}

/** Un brouillon illisible vaut un brouillon vide : la visite reste utilisable. */
export function lireBrouillon(stockage: Stockage, cle: string): Brouillon {
  let lu: Record<string, unknown> = {};
  try {
    const json: unknown = JSON.parse(stockage.getItem(cle) ?? "null");
    if (json && typeof json === "object") lu = json as Record<string, unknown>;
  } catch { /* stockage refusé ou contenu illisible */ }
  return {
    remarques: textes(lu.remarques),
    renseignements: texte(lu.renseignements),
    remarquesGenerales: texte(lu.remarquesGenerales),
    delais: textes(lu.delais),
  };
}

/** `false` si l'appareil refuse l'écriture : l'écran doit alors le dire. */
export function modifierBrouillon(stockage: Stockage, cle: string, changer: (b: Brouillon) => Brouillon): boolean {
  const b = changer(lireBrouillon(stockage, cle));
  const vide = !b.renseignements && !b.remarquesGenerales
    && !Object.values(b.remarques).some(Boolean) && !Object.values(b.delais).some(Boolean);
  try {
    if (vide) stockage.removeItem(cle);
    else stockage.setItem(cle, JSON.stringify(b));
    return true;
  } catch {
    return false;
  }
}

export function retirerRemarque(b: Brouillon, pointId: string): Brouillon {
  const remarques = { ...b.remarques };
  delete remarques[pointId];
  return { ...b, remarques };
}

export function effacerBrouillon(stockage: Stockage, cle: string): void {
  try { stockage.removeItem(cle); } catch { /* rien à effacer */ }
}

/** Texte d'un brouillon que la remarque enregistrée ne reprend pas. */
export function remarqueOrpheline(brouillon: string | undefined, remarque: string | null | undefined): string | null {
  const texteBrouillon = brouillon?.trim();
  if (!texteBrouillon || (remarque ?? "").includes(texteBrouillon)) return null;
  return brouillon ?? null;
}
