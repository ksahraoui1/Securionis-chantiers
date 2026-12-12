import { declarationPubliee } from "@/lib/entreprise/declaration";

/** Lien de pied de page, absent tant qu'aucune déclaration n'est publiée. */
export async function LienConfidentialite() {
  if (!(await declarationPubliee())) return null;
  return <>{" · "}<a href="/confidentialite" className="inline-flex items-center min-h-touch underline">Confidentialité</a></>;
}
