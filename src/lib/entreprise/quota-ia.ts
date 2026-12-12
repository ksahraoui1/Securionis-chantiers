import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";

/**
 * Réserve une demande à l'IA sur le plafond mensuel de l'entreprise, juste
 * avant l'appel payant. Sans plafond en base (entreprise d'origine), tout
 * passe. Rend la réponse de refus, ou `null` si l'appel est permis.
 */
export async function refuserSiQuotaIa(userId: string): Promise<NextResponse | null> {
  const service = await createServiceClient();
  const { data, error } = await service.rpc("consommer_quota_ia", { p_utilisateur: userId });
  if (error) {
    console.error("Plafond de l'IA :", error.message);
    return NextResponse.json({ error: "Vérification du plafond d'utilisation de l'IA indisponible. Réessayez plus tard." }, { status: 503 });
  }
  if (data !== true) {
    return NextResponse.json({ error: "Le nombre de demandes à l'IA prévu ce mois pour votre entreprise est atteint. Il se renouvelle le 1er du mois." }, { status: 429 });
  }
  return null;
}
