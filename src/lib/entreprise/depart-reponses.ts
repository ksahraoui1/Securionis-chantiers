import { NextResponse } from "next/server";

const CAS: Array<[string, string, number]> = [
  ["DEPART_INTERDIT", "Cette entreprise ne peut pas quitter la plateforme.", 409],
  ["NOM_DIFFERENT", "Le nom saisi ne correspond pas à celui de l'entreprise.", 400],
  ["DEPART_INTROUVABLE", "Aucun départ à annuler, ou suppression déjà confirmée.", 409],
  ["DESTRUCTION_PREMATUREE", "Le délai n'est pas écoulé : trois mois, et quinze jours après l'avertissement.", 409],
  ["FACTURES_PRESENTES", "Cette entreprise a des factures, à conserver dix ans. Rien n'a été supprimé.", 409],
  ["TABLES_NON_COUVERTES", "Une table n'est pas couverte par la suppression. Rien n'a été supprimé.", 500],
  ["Accès refusé", "Accès non autorisé", 403],
];

/** Réponse d'une décision sur un départ ; `null` si la base l'a acceptée. */
export function reponseDepart(error: { message: string } | null): NextResponse | null {
  if (!error) return null;
  const cas = CAS.find(([code]) => error.message.includes(code));
  if (!cas || cas[2] === 500) console.error("Départ d'une entreprise :", error.message);
  return NextResponse.json({ error: cas?.[1] ?? "Opération impossible. Rien n'a été modifié." }, { status: cas?.[2] ?? 500 });
}
