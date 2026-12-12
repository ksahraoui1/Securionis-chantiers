import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/rate-limit";
import { exigerSuperutilisateur } from "@/lib/entreprise/superutilisateur";
import { lireCorps, TROP } from "@/lib/entreprise/inscription";
import { copierDocumentsDepart } from "@/lib/entreprise/documents-depart";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Reprend la copie des documents de départ d'une entreprise. */
export async function POST(request: Request) {
  const acces = await exigerSuperutilisateur(await createClient());
  if (acces.response) return acces.response;
  if (!(await checkRateLimit(`plateforme:${acces.user.id}`, 60, 60 * 60 * 1000))) return TROP();
  const corps = await lireCorps(request);
  if (typeof corps?.entrepriseId !== "string" || !UUID.test(corps.entrepriseId)) {
    return NextResponse.json({ error: "Demande invalide" }, { status: 400 });
  }
  const restants = await copierDocumentsDepart(corps.entrepriseId);
  if (restants === null) return NextResponse.json({ error: "Copie indisponible. Réessayez plus tard." }, { status: 503 });
  if (restants > 0) return NextResponse.json({ error: `${restants} document(s) n'ont pas pu être copiés. Réessayez.` }, { status: 502 });
  return NextResponse.json({ success: true });
}
