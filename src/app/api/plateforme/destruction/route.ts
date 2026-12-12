import { NextResponse } from "next/server";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/rate-limit";
import { exigerSuperutilisateur } from "@/lib/entreprise/superutilisateur";
import { lireCorps, TROP } from "@/lib/entreprise/inscription";
import { viderFichiersDetruits } from "@/lib/entreprise/depart";
import { reponseDepart } from "@/lib/entreprise/depart-reponses";
import { envoyerSuppressionFaite } from "@/lib/email/depart";

export const maxDuration = 600;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Suppression définitive, sans retour. La base enregistre d'abord la
 * confirmation sur la session du superutilisateur, puis refait tous les
 * contrôles avant d'effacer, en une transaction. Les fichiers suivent.
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const acces = await exigerSuperutilisateur(supabase);
  if (acces.response) return acces.response;
  if (!(await checkRateLimit(`plateforme:${acces.user.id}`, 60, 60 * 60 * 1000))) return TROP();
  const corps = await lireCorps(request);
  if (typeof corps?.entrepriseId !== "string" || !UUID.test(corps.entrepriseId) || typeof corps.nom !== "string") return NextResponse.json({ error: "Demande invalide" }, { status: 400 });

  const confirmation = reponseDepart((await supabase.rpc("plateforme_confirmer_destruction", { p_entreprise: corps.entrepriseId, p_nom: corps.nom })).error);
  if (confirmation) return confirmation;
  const { data, error } = await (await createServiceClient()).rpc("detruire_entreprise", { p_entreprise: corps.entrepriseId });
  const refus = reponseDepart(error);
  if (refus) return refus;

  const fichiersRestants = await viderFichiersDetruits();
  let emailEnvoye = false;
  if (data?.adresses?.length) {
    try { await envoyerSuppressionFaite(data.adresses, data.nom); emailEnvoye = true; }
    catch (err) { console.error("Suppression, email final :", err instanceof Error ? err.message : err); }
  }
  return NextResponse.json({ success: true, fichiersRestants, emailEnvoye });
}

/** Reprend le retrait des fichiers d'entreprises déjà supprimées. */
export async function PATCH() {
  const acces = await exigerSuperutilisateur(await createClient());
  if (acces.response) return acces.response;
  if (!(await checkRateLimit(`plateforme:${acces.user.id}`, 60, 60 * 60 * 1000))) return TROP();
  const restants = await viderFichiersDetruits();
  if (restants !== 0) return NextResponse.json({ error: "Des fichiers n'ont pas pu être retirés. Réessayez plus tard." }, { status: 503 });
  return NextResponse.json({ success: true });
}
