import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/rate-limit";
import { cleAppelant, empreinte, FERMEES, jetonValide, LIEN_INVALIDE, lireCorps, TROP } from "@/lib/entreprise/inscription";

/** Affiche à qui appartient le lien, sans rien créer. */
export async function POST(request: Request) {
  if (!(await checkRateLimit(`inscription-lien:${cleAppelant(request)}`, 30, 60 * 60 * 1000))) return TROP();
  const jeton = (await lireCorps(request))?.jeton;
  if (!jetonValide(jeton)) return LIEN_INVALIDE();
  const { data, error } = await (await createServiceClient()).rpc("lire_inscription_entreprise", { p_jeton_hash: empreinte(jeton) });
  if (error) return NextResponse.json({ error: "Vérification impossible pour le moment. Réessayez plus tard." }, { status: 503 });
  if (!data) return LIEN_INVALIDE();
  if (!data.ouverte) return FERMEES();
  return NextResponse.json({ entreprise: data.entreprise, nom: data.nom, email: data.email, contrat: data.contrat });
}
