import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { chargerFacture } from "@/lib/facturation/donnees";
import { UUID } from "@/lib/facturation/acces";
import type { ChantierFacturation } from "@/lib/facturation/types";
import { RevueFacture } from "@/components/facturation/revue-facture";

export default async function FacturePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const supabase = await createClient();
  const facture = await chargerFacture(supabase, id);
  if (!facture) notFound();

  const ids = [...new Set(facture.sources.map((s) => s.chantier_id).filter(Boolean) as string[])];
  const { data } = ids.length
    ? await supabase.from("chantiers").select("id, client_id, numero_camac, nom, nature_travaux, libelle_facture, tarif_facture").in("id", ids)
    : { data: [] };
  const chantiers = ((data ?? []) as ChantierFacturation[]).map((c) => ({ ...c, tarif_facture: c.tarif_facture == null ? null : Number(c.tarif_facture) }));

  // `key` : une nouvelle révision remonte le composant avec l'état relu.
  return <RevueFacture key={`${facture.id}-${facture.revision}-${facture.statut}`} facture={facture} chantiers={chantiers} />;
}
