import { after, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/rate-limit";
import { exigerSuperutilisateur } from "@/lib/entreprise/superutilisateur";
import { lireCorps, TROP } from "@/lib/entreprise/inscription";
import { notifierDeparts } from "@/lib/entreprise/depart";
import { reponseDepart } from "@/lib/entreprise/depart-reponses";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Enregistre un départ demandé autrement que dans l'application. */
export async function POST(request: Request) {
  const supabase = await createClient();
  const acces = await exigerSuperutilisateur(supabase);
  if (acces.response) return acces.response;
  if (!(await checkRateLimit(`plateforme:${acces.user.id}`, 60, 60 * 60 * 1000))) return TROP();
  const corps = await lireCorps(request);
  if (typeof corps?.entrepriseId !== "string" || !UUID.test(corps.entrepriseId) || typeof corps.nom !== "string") return NextResponse.json({ error: "Demande invalide" }, { status: 400 });
  const refus = reponseDepart((await supabase.rpc("plateforme_enregistrer_depart", { p_entreprise: corps.entrepriseId, p_nom: corps.nom })).error);
  if (refus) return refus;
  after(async () => { await notifierDeparts(); });
  return NextResponse.json({ success: true });
}

export async function DELETE(request: Request) {
  const supabase = await createClient();
  const acces = await exigerSuperutilisateur(supabase);
  if (acces.response) return acces.response;
  if (!(await checkRateLimit(`plateforme:${acces.user.id}`, 60, 60 * 60 * 1000))) return TROP();
  const corps = await lireCorps(request);
  if (typeof corps?.entrepriseId !== "string" || !UUID.test(corps.entrepriseId)) return NextResponse.json({ error: "Demande invalide" }, { status: 400 });
  return reponseDepart((await supabase.rpc("plateforme_annuler_depart", { p_entreprise: corps.entrepriseId })).error) ?? NextResponse.json({ success: true });
}
