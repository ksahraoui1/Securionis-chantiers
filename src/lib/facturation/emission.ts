// PDF des factures émises : produit une seule fois depuis le snapshot, déposé
// dans le bucket privé `factures` (sans écrasement), puis relu avec contrôle
// de l'empreinte SHA-256 à chaque téléchargement.
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createServiceClient } from "@/lib/supabase/server";
import { creerChargeurImagesPdf } from "@/lib/supabase/pdf-images";
import { documentDepuisFacture, type FactureChargee, type ParametresFacturation } from "@/lib/facturation/donnees";
import { genererPdfFacture } from "@/lib/facturation/pdf";

const sha256 = (octets: Uint8Array) => createHash("sha256").update(octets).digest("hex");

export async function logoEntreprise(sb: SupabaseClient, entrepriseId: string): Promise<string | null> {
  try {
    const { data } = await sb.from("entreprises").select("logo_url").eq("id", entrepriseId).maybeSingle();
    if (!data?.logo_url) return null;
    return await creerChargeurImagesPdf(sb)(data.logo_url as string, "rapports");
  } catch {
    // Un logo illisible ne bloque pas la facture : le nom de l'émetteur le remplace.
    return null;
  }
}

export function cheminPdfFacture(facture: Pick<FactureChargee, "entreprise_id" | "id" | "numero" | "date_facture">): string {
  return `${facture.entreprise_id}/${facture.date_facture.slice(0, 4)}/${facture.numero}-${facture.id}.pdf`;
}

async function lireObjet(service: SupabaseClient, chemin: string): Promise<Buffer | null> {
  const { data, error } = await service.storage.from("factures").download(chemin);
  if (error || !data) return null;
  return Buffer.from(await data.arrayBuffer());
}

/** Rendu d'un brouillon ou d'une facture, sans archivage. */
export async function rendrePdf(sb: SupabaseClient, facture: FactureChargee, parametres: ParametresFacturation | null): Promise<Buffer> {
  return genererPdfFacture(documentDepuisFacture(facture, parametres), await logoEntreprise(sb, facture.entreprise_id));
}

/**
 * PDF figé d'une facture émise. Produit et archivé au premier appel (après
 * l'émission, ou en reprise si ce premier dépôt a échoué), relu ensuite.
 * `sb` est le client de l'administrateur : c'est lui qui atteste le dépôt.
 */
export async function assurerPdfEmis(sb: SupabaseClient, facture: FactureChargee): Promise<Buffer> {
  if (facture.statut === "brouillon" || !facture.numero) throw new Error("Facture non émise.");
  const service = await createServiceClient();
  if (facture.pdf_path && facture.pdf_sha256) {
    const octets = await lireObjet(service, facture.pdf_path);
    if (!octets) throw new Error("PDF archivé introuvable.");
    if (sha256(octets) !== facture.pdf_sha256) throw new Error("Empreinte du PDF archivé invalide.");
    return octets;
  }
  const chemin = cheminPdfFacture(facture);
  let octets: Buffer = await rendrePdf(sb, facture, null);
  const depot = await service.storage.from("factures").upload(chemin, octets, { contentType: "application/pdf", upsert: false });
  if (depot.error) {
    // Dépôt précédent réussi mais non attesté : on reprend l'objet existant,
    // jamais on ne l'écrase.
    const existant = await lireObjet(service, chemin);
    if (!existant) throw new Error(`Dépôt du PDF impossible : ${depot.error.message}`);
    octets = existant;
  }
  const { error } = await sb.rpc("attacher_pdf_facture", { p_facture: facture.id, p_path: chemin, p_sha256: sha256(octets) });
  if (error) throw new Error(`Archivage du PDF refusé : ${error.message}`);
  return octets;
}
