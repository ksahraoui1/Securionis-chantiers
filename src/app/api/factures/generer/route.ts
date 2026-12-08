import { NextRequest, NextResponse } from "next/server";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/rate-limit";
import { exigerAdministrateur } from "@/lib/facturation/acces";
import { genererBrouillons } from "@/lib/facturation/donnees";
import { normaliserPeriode } from "@/lib/facturation/format";

export const maxDuration = 120;

/** « Générer maintenant » : brouillons d'un mois donné (rattrapage, essais). */
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const acces = await exigerAdministrateur(supabase);
  if (acces.response) return acces.response;
  if (!(await checkRateLimit(`factures-generer:${acces.user.id}`, 20, 3600_000))) {
    return NextResponse.json({ error: "Trop de générations. Réessayez dans une heure." }, { status: 429 });
  }
  const corps = await request.json().catch(() => null) as { periode?: unknown } | null;
  const periode = typeof corps?.periode === "string" ? normaliserPeriode(corps.periode) : null;
  if (!periode) return NextResponse.json({ error: "Mois invalide (format AAAA-MM)." }, { status: 400 });

  const service = await createServiceClient();
  const { data: execution } = await service.from("facturation_executions")
    .insert({ entreprise_id: acces.entrepriseId, periode, declencheur: "manuel", lance_par: acces.user.id })
    .select("id").single();
  try {
    const resultat = await genererBrouillons(supabase, { entrepriseId: acces.entrepriseId, periode, mode: "manuel" });
    if (execution) {
      await service.from("facturation_executions").update({
        termine_le: new Date().toISOString(),
        statut: resultat.erreurs.length ? "partiel" : "succes",
        nb_factures: resultat.creees.length,
        details: { creees: resultat.creees, existantes: resultat.existantes, sans_client: resultat.sansClient },
        erreurs: resultat.erreurs,
      }).eq("id", execution.id);
    }
    return NextResponse.json(resultat);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Génération impossible.";
    if (execution) {
      await service.from("facturation_executions").update({ termine_le: new Date().toISOString(), statut: "echec", erreurs: [{ message }] }).eq("id", execution.id);
    }
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
