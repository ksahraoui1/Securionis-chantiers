import { NextResponse } from "next/server";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/rate-limit";
import { entier, exigerSuperutilisateur } from "@/lib/entreprise/superutilisateur";
import { lireCorps, TROP } from "@/lib/entreprise/inscription";

/** Ouvre ou ferme les inscriptions et fixe le nombre d'entreprises acceptées. */
export async function PATCH(request: Request) {
  const acces = await exigerSuperutilisateur(await createClient());
  if (acces.response) return acces.response;
  if (!(await checkRateLimit(`plateforme:${acces.user.id}`, 60, 60 * 60 * 1000))) return TROP();
  const corps = await lireCorps(request);
  if (!corps || typeof corps.ouvertes !== "boolean" || !entier(corps.maxEntreprises, 0, 10000)) {
    return NextResponse.json({ error: "Demande invalide" }, { status: 400 });
  }
  const { error } = await (await createServiceClient()).rpc("plateforme_regler", {
    p_acteur: acces.user.id, p_ouvertes: corps.ouvertes, p_max_entreprises: corps.maxEntreprises,
  });
  if (error?.message.includes("CONTRAT_ABSENT")) {
    return NextResponse.json({ error: "Publiez d'abord le contrat de traitement des données." }, { status: 409 });
  }
  if (error) {
    console.error("Réglages de la plateforme :", error.message);
    return NextResponse.json({ error: "Réglage impossible. Rien n'a été modifié." }, { status: 500 });
  }
  return NextResponse.json({ success: true });
}
