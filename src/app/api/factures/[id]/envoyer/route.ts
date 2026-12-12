import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/rate-limit";
import { refuserSiQuotaEmails } from "@/lib/entreprise/quota-emails";
import { exigerAdministrateur, UUID } from "@/lib/facturation/acces";
import { chargerFacture, chargerParametres } from "@/lib/facturation/donnees";
import { assurerPdfEmis } from "@/lib/facturation/emission";
import { emailValide, envoyerFacture } from "@/lib/facturation/email";

/** Envoi (ou renvoi explicite) d'une facture émise, PDF figé en pièce jointe. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Identifiant invalide." }, { status: 400 });
  const supabase = await createClient();
  const acces = await exigerAdministrateur(supabase);
  if (acces.response) return acces.response;
  const corps = await request.json().catch(() => ({})) as { destinataire?: unknown };
  const facture = await chargerFacture(supabase, id).catch(() => null);
  if (!facture) return NextResponse.json({ error: "Facture introuvable." }, { status: 404 });
  if (facture.statut === "brouillon" || facture.statut === "annulee" || !facture.numero) {
    return NextResponse.json({ error: "Seule une facture émise s'envoie." }, { status: 409 });
  }
  const destinataire = typeof corps.destinataire === "string" && corps.destinataire.trim() ? corps.destinataire.trim() : facture.client.email_facturation;
  if (!emailValide(destinataire)) return NextResponse.json({ error: "Adresse e-mail invalide." }, { status: 400 });
  if (!(await checkRateLimit(`factures-envoi:${acces.user.id}`, 30, 3600_000))
      || !(await checkRateLimit(`factures-envoi-dest:${destinataire.toLowerCase()}`, 5, 3600_000))) {
    return NextResponse.json({ error: "Trop d'envois. Réessayez plus tard." }, { status: 429 });
  }
  const quota = await refuserSiQuotaEmails(acces.user.id, 1);
  if (quota) return quota;
  try {
    const pdf = await assurerPdfEmis(supabase, facture);
    const parametres = await chargerParametres(supabase, acces.entrepriseId);
    await envoyerFacture({
      destinataire, repondreA: parametres.email || null, emetteur: parametres.emetteur_nom,
      numero: facture.numero, dateFacture: facture.date_facture, montant: facture.montant_total, pdf,
    });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Envoi impossible." }, { status: 502 });
  }
  const { error } = await supabase.rpc("marquer_facture_envoyee", { p_facture: id, p_destinataire: destinataire });
  return NextResponse.json({ envoyee: true, avertissement: error ? "Envoi effectué mais non enregistré." : null });
}
