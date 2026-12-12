import { NextResponse } from "next/server";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/rate-limit";
import { entier, exigerSuperutilisateur } from "@/lib/entreprise/superutilisateur";
import { lireCorps, TROP } from "@/lib/entreprise/inscription";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Suspend, réactive ou limite une entreprise. N'efface jamais rien. */
export async function PATCH(request: Request) {
  const acces = await exigerSuperutilisateur(await createClient());
  if (acces.response) return acces.response;
  if (!(await checkRateLimit(`plateforme:${acces.user.id}`, 60, 60 * 60 * 1000))) return TROP();
  const corps = await lireCorps(request);
  if (!corps || typeof corps.entrepriseId !== "string" || !UUID.test(corps.entrepriseId) || typeof corps.suspendue !== "boolean"
    || !(corps.maxComptes === null || entier(corps.maxComptes, 1, 1000))
    || !(corps.maxEmailsJour === null || entier(corps.maxEmailsJour, 1, 10000))
    || !(corps.maxIaMois === null || entier(corps.maxIaMois, 1, 100000))) {
    return NextResponse.json({ error: "Demande invalide" }, { status: 400 });
  }
  const { error } = await (await createServiceClient()).rpc("plateforme_modifier_entreprise", {
    p_acteur: acces.user.id, p_entreprise: corps.entrepriseId, p_suspendue: corps.suspendue,
    p_max_comptes: corps.maxComptes, p_max_emails: corps.maxEmailsJour, p_max_ia: corps.maxIaMois,
  });
  if (error?.message.includes("ENTREPRISE_PROTEGEE")) {
    return NextResponse.json({ error: "Votre propre entreprise ne peut être ni suspendue ni limitée." }, { status: 409 });
  }
  if (error?.message.includes("ENTREPRISE_INTROUVABLE")) return NextResponse.json({ error: "Entreprise introuvable" }, { status: 404 });
  if (error) {
    console.error("Modification d'une entreprise :", error.message);
    return NextResponse.json({ error: "Modification impossible. Rien n'a été modifié." }, { status: 500 });
  }
  return NextResponse.json({ success: true });
}
