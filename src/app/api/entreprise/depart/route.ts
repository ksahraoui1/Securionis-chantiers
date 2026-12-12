import { after, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireApiUser } from "@/lib/supabase/require-api-user";
import { checkRateLimit } from "@/lib/rate-limit";
import { lireCorps, TROP } from "@/lib/entreprise/inscription";
import { notifierDeparts } from "@/lib/entreprise/depart";
import { reponseDepart } from "@/lib/entreprise/depart-reponses";

/** Annonce du départ par l'administrateur. La base décide, sur sa session. */
export async function POST(request: Request) {
  const supabase = await createClient();
  const acces = await requireApiUser(supabase);
  if (acces.response) return acces.response;
  if (!(await checkRateLimit(`depart:${acces.user.id}`, 10, 60 * 60 * 1000))) return TROP();
  const corps = await lireCorps(request);
  if (typeof corps?.nom !== "string") return NextResponse.json({ error: "Demande invalide" }, { status: 400 });
  const refus = reponseDepart((await supabase.rpc("demander_depart", { p_nom: corps.nom })).error);
  if (refus) return refus;
  after(async () => { await notifierDeparts(); });
  return NextResponse.json({ success: true });
}

/** Annulation, possible jusqu'à la confirmation de la suppression. */
export async function DELETE() {
  const supabase = await createClient();
  const acces = await requireApiUser(supabase);
  if (acces.response) return acces.response;
  if (!(await checkRateLimit(`depart:${acces.user.id}`, 10, 60 * 60 * 1000))) return TROP();
  return reponseDepart((await supabase.rpc("annuler_depart")).error) ?? NextResponse.json({ success: true });
}
