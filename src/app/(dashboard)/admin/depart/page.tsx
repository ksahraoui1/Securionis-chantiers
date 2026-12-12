import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { decouper, type Fichier } from "@/lib/entreprise/export";
import { DepartEntreprise } from "./depart-entreprise";

export const metadata = { title: "Export et départ" };

export default async function PageDepart() {
  const supabase = await createClient();
  const [possible, etat, fichiers, entreprise, visites, exports, contrat] = await Promise.all([
    supabase.rpc("depart_possible"), supabase.rpc("etat_depart"), supabase.rpc("exporter_fichiers"),
    supabase.from("entreprises").select("nom").single(),
    supabase.from("visites").select("id", { count: "exact", head: true }).neq("statut", "terminee"),
    supabase.from("audit_logs").select("created_at, details").eq("action", "export_entreprise").order("created_at", { ascending: false }).limit(1),
    supabase.rpc("mon_contrat"),
  ]);
  if (possible.error?.code === "42501") redirect("/dashboard");
  if (possible.error || etat.error || fichiers.error || entreprise.error || contrat.error) throw new Error("Page indisponible. Réessayez plus tard.");
  const liste = (fichiers.data ?? []) as Fichier[];
  const dernier = exports.data?.[0];
  return (
    <DepartEntreprise
      nom={entreprise.data.nom} possible={possible.data === true} etat={etat.data} contrat={contrat.data}
      parties={decouper(liste).length} fichiers={liste.length} octets={liste.reduce((t, f) => t + (f.taille ?? 0), 0)}
      visitesOuvertes={visites.count ?? 0}
      dernierExport={dernier ? { le: dernier.created_at, manquants: Number((dernier.details as { manquants?: number } | null)?.manquants ?? 0) } : null}
    />
  );
}
