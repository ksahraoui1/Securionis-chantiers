import { createServiceClient } from "@/lib/supabase/server";

const SIMULTANES = 6;

/**
 * Copie dans l'espace d'une nouvelle entreprise les documents de départ qui y
 * manquent encore, et renvoie ce qui reste. Rejouable : la base tient la file et
 * n'inscrit un document qu'une fois son fichier présent. `null` si la base ne
 * répond pas.
 */
export async function copierDocumentsDepart(entreprise: string): Promise<number | null> {
  const service = await createServiceClient();
  const { data: file, error } = await service.rpc("documents_depart_manquants", { p_entreprise: entreprise });
  if (error || !file) { console.error("Documents de départ, lecture :", error?.message); return null; }

  const attente = [...file];
  let restants = 0;
  await Promise.all(Array.from({ length: SIMULTANES }, async () => {
    for (let d = attente.shift(); d; d = attente.shift()) {
      try {
        // Un fichier déjà présent vient d'un essai interrompu : l'inscription
        // ci-dessous, qui vérifie sa présence, tranche.
        const copie = await service.storage.from("rapports").copy(d.source, d.cible);
        const { error: refus } = await service.rpc("enregistrer_document_depart", { p_entreprise: entreprise, p_source: d.source_id });
        if (refus) throw new Error(copie.error?.message ?? refus.message);
      } catch (err) {
        restants++;
        console.error(`Document de départ ${d.source_id} :`, err instanceof Error ? err.message : err);
      }
    }
  }));
  return restants;
}
