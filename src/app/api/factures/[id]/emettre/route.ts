import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/rate-limit";
import { refuserSiQuotaEmails } from "@/lib/entreprise/quota-emails";
import { exigerAdministrateur, reponseErreurSql, UUID } from "@/lib/facturation/acces";
import { chargerFacture, chargerParametres } from "@/lib/facturation/donnees";
import { assurerPdfEmis } from "@/lib/facturation/emission";
import { emailValide, envoyerFacture } from "@/lib/facturation/email";

export const maxDuration = 60;

/**
 * Validation d'un brouillon : numéro définitif et snapshot (une transaction),
 * puis PDF figé et archivé, puis envoi facultatif. Un échec après l'émission
 * n'annule rien : la facture reste émise et le PDF se reproduit à la demande.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Identifiant invalide." }, { status: 400 });
  const supabase = await createClient();
  const acces = await exigerAdministrateur(supabase);
  if (acces.response) return acces.response;
  if (!(await checkRateLimit(`factures-emettre:${acces.user.id}`, 60, 3600_000))) {
    return NextResponse.json({ error: "Trop d'émissions. Réessayez plus tard." }, { status: 429 });
  }
  const corps = await request.json().catch(() => null) as { revision?: unknown; envoyer?: unknown } | null;
  if (!corps || !Number.isInteger(corps.revision)) return NextResponse.json({ error: "Révision requise." }, { status: 400 });

  const { data, error } = await supabase.rpc("emettre_facture", { p_facture: id, p_revision: corps.revision });
  if (error) return reponseErreurSql(error);
  const { numero } = data as { numero: string; deja_emise: boolean };

  const avertissements: string[] = [];
  let envoyee = false;
  try {
    const facture = await chargerFacture(supabase, id);
    if (!facture) throw new Error("Facture introuvable après émission.");
    const pdf = await assurerPdfEmis(supabase, facture);
    if (corps.envoyer === true) {
      if (!emailValide(facture.client.email_facturation)) {
        avertissements.push("Aucune adresse de facturation valide pour ce client : facture non envoyée.");
      } else if (facture.email_envoye_le) {
        avertissements.push("Facture déjà envoyée : pas de second envoi automatique.");
      } else if (await refuserSiQuotaEmails(acces.user.id, 1)) {
        avertissements.push("Nombre d'envois autorisés par jour atteint : facture non envoyée.");
      } else {
        const parametres = await chargerParametres(supabase, acces.entrepriseId);
        await envoyerFacture({
          destinataire: facture.client.email_facturation, repondreA: parametres.email || null,
          emetteur: parametres.emetteur_nom, numero, dateFacture: facture.date_facture, montant: facture.montant_total, pdf,
        });
        const marque = await supabase.rpc("marquer_facture_envoyee", { p_facture: id, p_destinataire: facture.client.email_facturation });
        if (marque.error) avertissements.push("Envoi effectué mais non enregistré.");
        envoyee = true;
      }
    }
  } catch (err) {
    avertissements.push(err instanceof Error ? err.message : "Étape après émission en échec.");
  }
  return NextResponse.json({ numero, envoyee, avertissements });
}
