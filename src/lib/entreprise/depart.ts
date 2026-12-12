import { createServiceClient } from "@/lib/supabase/server";
import { envoyerAvis, type Avis } from "@/lib/email/depart";

const LOT = 100;

/**
 * Envoie les avis dus : annonce, avertissement quinze jours avant, rappel au
 * propriétaire. Un avis n'est marqué qu'une fois accepté par le service
 * d'email : un avertissement non parti repousse la suppression d'autant.
 */
export async function notifierDeparts(): Promise<{ envoyes: number; erreurs: number }> {
  const service = await createServiceClient();
  const { data, error } = await service.rpc("departs_a_notifier");
  if (error) { console.error("Départs, lecture :", error.message); return { envoyes: 0, erreurs: 1 }; }
  let envoyes = 0, erreurs = 0;
  for (const avis of (data ?? []) as Avis[]) {
    try {
      if (!avis.adresses.length) throw new Error("aucune adresse");
      await envoyerAvis(avis);
      const { error: refus } = await service.rpc("depart_notifie", { p_entreprise: avis.entreprise_id, p_type: avis.type });
      if (refus) throw new Error(refus.message);
      envoyes++;
    } catch (err) {
      erreurs++;
      console.error(`Départ, avis « ${avis.type} » (${avis.entreprise_id}) :`, err instanceof Error ? err.message : err);
    }
  }
  return { envoyes, erreurs };
}

/**
 * Retire du stockage les fichiers des entreprises supprimées et renvoie ce qui
 * reste. Rejouable : la base retire de la file ce que le stockage n'a plus.
 * `null` si la base ne répond pas.
 */
export async function viderFichiersDetruits(): Promise<number | null> {
  const service = await createServiceClient();
  let precedent = "";
  for (;;) {
    const { data, error } = await service.rpc("fichiers_a_detruire", { p_limite: LOT });
    if (error) { console.error("Fichiers à détruire :", error.message); return null; }
    const lot = (data ?? []) as { bucket: string; chemin: string }[];
    if (!lot.length) return 0;
    // Le même lot deux fois de suite : le stockage ne l'a pas retiré.
    const cle = JSON.stringify(lot);
    if (cle === precedent) return lot.length;
    precedent = cle;
    for (const bucket of new Set(lot.map((f) => f.bucket))) {
      const { error: refus } = await service.storage.from(bucket).remove(lot.filter((f) => f.bucket === bucket).map((f) => f.chemin));
      if (refus) console.error(`Fichiers à détruire (${bucket}) :`, refus.message);
    }
  }
}
