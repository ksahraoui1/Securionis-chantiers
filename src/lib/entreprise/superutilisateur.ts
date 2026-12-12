import type { SupabaseClient, User } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/supabase/require-api-user";

/**
 * La décision vient de la base, sur la session réelle : second facteur validé
 * et compte désigné. Le rôle administrateur d'une entreprise n'y donne pas droit.
 */
export async function exigerSuperutilisateur(supabase: SupabaseClient): Promise<{ user: User; response: null } | { user: null; response: NextResponse }> {
  const acces = await requireApiUser(supabase);
  if (acces.response) return acces;
  const { data, error } = await supabase.rpc("est_superutilisateur");
  if (error) return { user: null, response: NextResponse.json({ error: "Vérification de sécurité indisponible. Réessayez plus tard." }, { status: 503 }) };
  if (data !== true) return { user: null, response: NextResponse.json({ error: "Accès non autorisé" }, { status: 403 }) };
  return acces;
}

export function entier(valeur: unknown, min: number, max: number): valeur is number {
  return typeof valeur === "number" && Number.isInteger(valeur) && valeur >= min && valeur <= max;
}
