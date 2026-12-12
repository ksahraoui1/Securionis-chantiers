import { NextResponse } from "next/server";
import { refuserSiPasMachine } from "@/lib/machine";
import { purgerDonneesExpirees } from "@/lib/entreprise/conservation";
import { notifierDeparts, viderFichiersDetruits } from "@/lib/entreprise/depart";

export const maxDuration = 300;

/**
 * Passage quotidien (minuterie du serveur) : envoie les avis dus et reprend le
 * retrait des fichiers restés en attente. Ne supprime jamais une entreprise.
 * Efface enfin les connexions et demandes dont la durée annoncée est passée.
 */
export async function POST(request: Request) {
  const refus = refuserSiPasMachine(request);
  if (refus) return refus;
  const avis = await notifierDeparts();
  const fichiersRestants = await viderFichiersDetruits();
  const effaces = await purgerDonneesExpirees();
  const ok = avis.erreurs === 0 && fichiersRestants === 0 && effaces !== null;
  return NextResponse.json({ ...avis, fichiersRestants, effaces }, { status: ok ? 200 : 500 });
}
