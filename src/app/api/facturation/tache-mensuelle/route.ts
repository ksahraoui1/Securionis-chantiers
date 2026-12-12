import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { refuserSiPasMachine } from "@/lib/machine";
import { genererBrouillons } from "@/lib/facturation/donnees";
import { envoyerRecapitulatif } from "@/lib/facturation/email";
import { moisPrecedent, normaliserPeriode } from "@/lib/facturation/format";

export const maxDuration = 300;

/**
 * Génération automatique du 1er du mois, appelée par la minuterie systemd du
 * serveur directement sur le conteneur (`refuserSiPasMachine`).
 * Ne crée que des brouillons ; rien n'est émis ni envoyé au client.
 */
export async function POST(request: NextRequest) {
  const refus = refuserSiPasMachine(request);
  if (refus) return refus;

  const corps = await request.json().catch(() => ({})) as { periode?: unknown };
  const periode = typeof corps.periode === "string" ? normaliserPeriode(corps.periode) : moisPrecedent();
  if (!periode) return NextResponse.json({ error: "Mois invalide." }, { status: 400 });

  const service = await createServiceClient();
  const { data: entreprises, error } = await service.from("facturation_parametres")
    .select("entreprise_id, email_notification").eq("generation_auto", true);
  if (error) return NextResponse.json({ error: "Paramètres illisibles." }, { status: 500 });

  const bilan: Array<{ entreprise_id: string; creees: number; existantes: number; erreurs: number; statut: string }> = [];
  for (const { entreprise_id, email_notification } of entreprises ?? []) {
    const { data: execution } = await service.from("facturation_executions")
      .insert({ entreprise_id, periode, declencheur: "automatique" }).select("id").single();
    try {
      const resultat = await genererBrouillons(service, { entrepriseId: entreprise_id, periode, mode: "automatique" });
      const statut = resultat.erreurs.length ? "partiel" : "succes";
      if (execution) {
        await service.from("facturation_executions").update({
          termine_le: new Date().toISOString(), statut, nb_factures: resultat.creees.length,
          details: { creees: resultat.creees, existantes: resultat.existantes, sans_client: resultat.sansClient },
          erreurs: resultat.erreurs,
        }).eq("id", execution.id);
      }
      if (email_notification && (resultat.creees.length || resultat.erreurs.length || resultat.sansClient.length)) {
        await envoyerRecapitulatif(email_notification, resultat, "automatique").catch((e) => {
          console.error("[facturation] récapitulatif non envoyé :", e instanceof Error ? e.message : e);
        });
      }
      bilan.push({ entreprise_id, creees: resultat.creees.length, existantes: resultat.existantes.length, erreurs: resultat.erreurs.length, statut });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Génération impossible.";
      console.error("[facturation] génération automatique en échec :", message);
      if (execution) {
        await service.from("facturation_executions").update({ termine_le: new Date().toISOString(), statut: "echec", erreurs: [{ message }] }).eq("id", execution.id);
      }
      bilan.push({ entreprise_id, creees: 0, existantes: 0, erreurs: 1, statut: "echec" });
    }
  }
  return NextResponse.json({ periode, entreprises: bilan });
}
