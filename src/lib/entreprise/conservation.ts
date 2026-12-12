import { createServiceClient } from "@/lib/supabase/server";

/**
 * Efface ce dont la durée annoncée par la déclaration de confidentialité est
 * passée (migration 077). Rend le nombre de lignes par catégorie, `null` en
 * cas d'échec : le passage du lendemain reprend.
 */
export async function purgerDonneesExpirees(): Promise<Record<string, number> | null> {
  try {
    const { data, error } = await (await createServiceClient()).rpc("purger_donnees_expirees");
    if (!error && data) return data as Record<string, number>;
    console.error("Effacement des données expirées :", error?.message ?? "réponse vide");
  } catch (err) {
    console.error("Effacement des données expirées :", err instanceof Error ? err.message : "échec");
  }
  return null;
}
