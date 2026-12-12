import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";

/**
 * Réserve `nombre` destinataires sur le quota quotidien de l'entreprise.
 *
 * Les limites horaires existantes valent par compte : une entreprise inscrite
 * librement pourrait sinon faire partir des centaines d'emails depuis le
 * domaine vérifié. Sans limite en base (entreprise d'origine), tout passe.
 * Rend la réponse de refus, ou `null` si l'envoi est permis.
 */
export async function refuserSiQuotaEmails(userId: string, nombre: number): Promise<NextResponse | null> {
  const service = await createServiceClient();
  const { data, error } = await service.rpc("consommer_quota_emails", { p_utilisateur: userId, p_nombre: nombre });
  if (error) {
    console.error("Quota d'emails :", error.message);
    return NextResponse.json({ error: "Vérification du quota d'envoi indisponible. Réessayez plus tard." }, { status: 503 });
  }
  if (data !== true) {
    return NextResponse.json({ error: "Le nombre d'envois autorisés par jour pour votre entreprise est atteint. Réessayez demain." }, { status: 429 });
  }
  return null;
}
