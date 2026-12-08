// Données de la QR-facture suisse. Module pur, testable sans PDF.
// IBAN classique (pas de QR-IBAN) : pas de référence, type « NON » ; le numéro
// de facture va dans les informations supplémentaires.
import type { Data } from "swissqrbill/types";
import type { DocumentFacture } from "@/lib/facturation/types";

const PAYS: Record<string, string> = {
  suisse: "CH", schweiz: "CH", switzerland: "CH", svizzera: "CH",
  france: "FR", allemagne: "DE", italie: "IT", autriche: "AT", liechtenstein: "LI",
};

export function codePays(pays: string | null | undefined): string {
  const cle = (pays ?? "").trim().toLowerCase();
  if (/^[a-z]{2}$/.test(cle)) return cle.toUpperCase();
  return PAYS[cle] ?? "CH";
}

/** `Rue de Pied-de-Ville 15` → rue et numéro séparés (adresse structurée). */
export function separerRue(rue: string): { address: string; buildingNumber?: string } {
  const correspondance = /^(.*\S)\s+(\d+[a-zA-Z]?(?:[-/]\d+[a-zA-Z]?)?)$/.exec(rue.trim());
  return correspondance
    ? { address: correspondance[1], buildingNumber: correspondance[2] }
    : { address: rue.trim() };
}

export function donneesQr(facture: DocumentFacture): Data {
  const e = facture.emetteur;
  const c = facture.client;
  const creancier = separerRue(e.creancier_rue || e.rue);
  const data: Data = {
    currency: "CHF",
    amount: facture.montant_total,
    creditor: {
      account: e.iban.replace(/\s+/g, ""),
      name: e.creancier_nom || e.emetteur_nom,
      ...creancier,
      zip: e.creancier_npa || e.npa,
      city: e.creancier_localite || e.localite,
      country: "CH",
    },
    additionalInformation: facture.provisoire ? "Facture (brouillon)" : `Facture ${facture.numero}`,
  };
  if (c.nom && c.npa && c.localite) {
    data.debtor = {
      name: c.nom,
      ...separerRue(c.rue || c.case_postale || ""),
      zip: c.npa,
      city: c.localite,
      country: codePays(c.pays),
    };
  }
  return data;
}
