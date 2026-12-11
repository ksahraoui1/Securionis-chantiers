/**
 * Versionnement des plans PE / EXE d'un chantier.
 *
 * `plan_type`, `plan_version` et `parent_version_id` ne sont renseignés que
 * par l'application (aucun trigger) : ces règles sont partagées par le
 * marquage depuis l'onglet Documents, le dépôt d'un plan et l'attribution
 * depuis la page de comparaison, pour qu'aucun des trois ne numérote à sa
 * manière.
 */

export type TypePlan = "PE" | "EXE";

interface DocumentVersionne {
  id: string;
  plan_type: string | null;
  plan_version: number | null;
}

/** Prochaine version libre d'un type, en ignorant éventuellement un document. */
export function versionSuivante(
  docs: DocumentVersionne[],
  type: TypePlan,
  sauf?: string
): number {
  const versions = docs
    .filter((d) => d.id !== sauf && d.plan_type === type)
    .map((d) => d.plan_version ?? 0);
  return (versions.length > 0 ? Math.max(...versions) : 0) + 1;
}

/** Document dont la version précède immédiatement `version`, pour le chaînage. */
export function versionPrecedente(
  docs: DocumentVersionne[],
  type: TypePlan,
  version: number,
  sauf?: string
): string | null {
  return (
    [...docs]
      .filter(
        (d) => d.id !== sauf && d.plan_type === type && (d.plan_version ?? 0) < version
      )
      .sort((a, b) => (b.plan_version ?? 0) - (a.plan_version ?? 0))[0]?.id ?? null
  );
}

/** Formats que la page de comparaison sait afficher (pdf.js ou image). */
export function estPlanComparable(nomFichier: string | null | undefined): boolean {
  return /\.(pdf|jpe?g|png)$/i.test(nomFichier ?? "");
}
